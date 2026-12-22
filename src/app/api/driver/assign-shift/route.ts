import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { D } from "@/lib/money";
import { prisma } from "@/lib/prisma";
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
    const shift = await prisma.$transaction(async tx => {
      const driver = await tx.user.findFirst({ where: { id: input.driverId, role: "DRIVER" }, select: { id: true } });
      if (!driver) throw new HttpError(400, "INVALID_DRIVER");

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

      return activeShift;
    }, { isolationLevel: "Serializable" });

    return apiSuccess({
      shiftId: shift.id,
      driverId: shift.driverId,
      status: shift.status,
      totalLoadedValue: shift.totalLoadedValue.toString(),
    }, { request, status: 201 });
  } catch (error) {
    return apiError(error, request);
  }
}
