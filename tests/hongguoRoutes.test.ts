import assert from "node:assert/strict";
import express from "express";
import { createServer, type Server } from "node:http";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import { createHongguoRouter } from "../hongguoRoutes";

test("Hongguo endpoints proxy fixed queries and gzip the series request", async () => {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    return new Response('{"ok":true}', {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const app = express();
  app.use(express.json());
  app.use("/api/hongguo", createHongguoRouter(fetchImpl));
  const server: Server = createServer(app);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}/api/hongguo`;

  try {
    assert.equal((await fetch(`${baseUrl}/get-list`)).status, 200);
    assert.equal(requests[0].url.pathname, "/reading/user/subscribe/list/v1/");
    assert.equal(requests[0].url.searchParams.get("offset"), "0");
    const getListHeaders = requests[0].init?.headers as Headers;
    assert.equal(getListHeaders.get("x-ladon"), "axL8lg==");
    assert.equal(getListHeaders.get("x-argus"), "lvwSaw==");

    assert.equal(
      (
        await fetch(`${baseUrl}/get-list`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ limit: 12, offset: 24 }),
        })
      ).status,
      200,
    );
    const listBody = JSON.parse(String(requests[1].init?.body));
    assert.equal(listBody.limit, 12);
    assert.equal(listBody.offset, 24);

    assert.equal(
      (await fetch(`${baseUrl}/video-model-data?video_id=12345`)).status,
      200,
    );
    assert.equal(requests[2].url.searchParams.get("video_id"), "12345");
    const videoHeaders = requests[2].init?.headers as Headers;
    assert.equal(videoHeaders.get("x-ladon"), null);
    assert.ok(videoHeaders.get("x-medusa"));

    assert.equal(
      (await fetch(`${baseUrl}/book-detail?book_id=67890`)).status,
      200,
    );
    assert.equal(requests[3].url.searchParams.get("book_id"), "67890");

    assert.equal(
      (
        await fetch(`${baseUrl}/book-id-by-series`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ series_id: "7711774188112972825" }),
        })
      ).status,
      200,
    );
    const compressedBody = Buffer.from(
      requests[4].init?.body as Uint8Array,
    );
    assert.equal(
      (requests[4].init?.headers as Headers).get("Content-Encoding"),
      "gzip",
    );
    assert.deepEqual(JSON.parse(gunzipSync(compressedBody).toString("utf8")), {
      biz_param: {
        caller_scene: "single_col",
        detail_page_version: 1,
        disable_digg_stat: false,
        disable_video_relate_book: false,
        from_video_id: "",
        need_all_video_definition: false,
        need_mp4_align: false,
        screen_width_px: "1078",
        source: 4,
        use_os_player: false,
        use_server_dns: false,
        video_id_type: 1,
      },
      series_id: "7711774188112972825",
    });

    assert.equal(
      (
        await fetch(`${baseUrl}/video-model-data`)
      ).status,
      400,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
