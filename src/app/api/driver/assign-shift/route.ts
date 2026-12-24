import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { D } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { isPrismaCode, withTransactionRetry } from "@/lib/prisma-errors";
import { lockEnabledDriver, recordDriverAssignment } from "@/lib/driver-assignment-lock";
import { z } from "zod";

const id = z.string().cuid();
const schema = z.object({
  driverId: id,
  orderIds: z.array(id).min(1).max(100).refine(values => new Set(values).size === values.length, "DUPLICATE_ORDER"),
}).strict();

export async function POST(request: Request) {
  try {
    await requireRole(["ADMIN", "ACCOUNTANT"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    }
    const input = schema.parse(await request.json());
    const result = await withTransactionRetry(() => prisma.$transaction(async tx => {
      const driver = { id: input.driverId };

      // A previous assignment may have committed while its HTTP response was lost.
      // Recognize the exact already-assigned order set without incrementing the shift twice.
      const assigned = await tx.order.findMany({
        where: { id: { in: input.orderIds } },
        select: {
          id: true,
          status: true,
          shiftId: true,
          shift: { select: { driverId: true } },
          deliveryStop: { select: { run: { select: { driverId: true } } } },
        },
      });
      const assignedShiftIds = new Set(assigned.map(order => order.shiftId).filter((value): value is string => Boolean(value)));
      const alreadyAssigned = assigned.length === input.orderIds.length
        && assignedShiftIds.size === 1
        && assigned.every(order =>
          ["LOADED_ON_VEHICLE", "DELIVERED_PAID", "DELIVERED_CREDIT"].includes(order.status)
          && order.shift?.driverId === driver.id
          && order.deliveryStop?.run.driverId === driver.id
          && Boolean(order.shiftId)
        );
      if (alreadyAssigned) {
        const existingShift = await tx.driverShift.findUnique({ where: { id: [...assignedShiftIds][0] } });
        if (!existingShift || existingShift.driverId !== driver.id) throw new HttpError(409, "ORDER_ASSIGNMENT_CONFLICT");
        return { shift: existingShift, replayed: true as const };
      }

      // A replay is read-only and remains idempotent even if the driver was
      // subsequently disabled. New assignments must pass the shared row lock.
      if (!await lockEnabledDriver(tx, input.driverId)) throw new HttpError(400, "INVALID_DRIVER");

      const orders = await tx.order.findMany({
        where: { id: { in: input.orderIds }, status: "PENDING_PROCUREMENT", shiftId: null },
        select: { id: true, finalPayableCod: true },
      });
      if (orders.length !== input.orderIds.length) throw new HttpError(409, "ORDER_ASSIGNMENT_CONFLICT");

      const [fulfillments, stops] = await Promise.all([
        tx.orderFulfillment.findMany({ where: { orderId: { in: input.orderIds } } }),
        tx.deliveryStop.findMany({ where: { orderId: { in: input.orderIds } }, include: { run: true } }),
      ]);

      for (const order of orders) {
        const fulfillment = fulfillments.find(item => item.orderId === order.id);
        const stop = stops.find(item => item.orderId === order.id);
        if (
          !fulfillment ||
          !stop ||
          fulfillment.status !== "LOADED" ||
          stop.status !== "LOADED" ||
          stop.run.status !== "LOADED" ||
          stop.run.driverId !== driver.id ||
          stop.run.warehouseId !== fulfillment.warehouseId
        ) {
          throw new HttpError(409, "WAREHOUSE_LOAD_ASSIGNMENT_CONFLICT");
        }
      }

      await recordDriverAssignment(tx, driver.id);
      const loaded = orders.reduce((sum, order) => sum.add(order.finalPayableCod), D(0));
      const openShift = await tx.driverShift.findFirst({
        where: { driverId: driver.id, status: "OPEN" },
        orderBy: [{ openedAt: "desc" }, { id: "desc" }],
        select: { id: true },
      });

      const activeShift = openShift
        ? await tx.driverShift.update({
            where: { id: openShift.id },
            data: { totalLoadedValue: { increment: loaded } },
          })
        : await tx.driverShift.create({
            data: { driverId: driver.id, totalLoadedValue: loaded },
          });

      const updated = await tx.order.updateMany({
        where: { id: { in: input.orderIds }, status: "PENDING_PROCUREMENT", shiftId: null },
        data: { shiftId: activeShift.id, status: "LOADED_ON_VEHICLE" },
      });
      if (updated.count !== input.orderIds.length) throw new HttpError(409, "ORDER_ASSIGNMENT_CONFLICT");

      return { shift: activeShift, replayed: false as const };
    }, { isolationLevel: "Serializable" }));

    return apiSuccess({
      shiftId: result.shift.id,
      driverId: result.shift.driverId,
      status: result.shift.status,
      totalLoadedValue: result.shift.totalLoadedValue.toString(),
      replayed: result.replayed,
    }, { request, status: result.replayed ? 200 : 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2034")) return apiError(new HttpError(409, "ORDER_ASSIGNMENT_CONFLICT_RETRY"), request);
    return apiError(error, request);
  }
}
