// Cloudflare entry point. The free plan allows a plain Worker only 10ms of CPU per
// request, which bcrypt and server rendering exceed. The Worker therefore only
// forwards, and the Next.js application runs inside a Durable Object (30s CPU).
import { DurableObject } from "cloudflare:workers";
import openNext from "../.open-next/worker.js";
import prismaWasm from "../.cloudflare/query_compiler.wasm";

globalThis.__zawadaPrismaWasm = prismaWasm;

const SHARDS = 4;

export class ZawadaApp extends DurableObject {
  fetch(request) {
    return openNext.fetch(request, this.env, this.ctx);
  }
}

const worker = {
  fetch(request, env) {
    // Overwrite client-supplied forwarding headers with the address Cloudflare verified.
    const headers = new Headers(request.headers);
    const ip = request.headers.get("cf-connecting-ip");
    for (const name of ["x-real-ip", "x-forwarded-for"]) {
      if (ip) headers.set(name, ip);
      else headers.delete(name);
    }
    const id = env.APP.idFromName(`app-${Math.floor(Math.random() * SHARDS)}`);
    return env.APP.get(id).fetch(new Request(request, { headers, redirect: "manual" }));
  },
};
export default worker;
