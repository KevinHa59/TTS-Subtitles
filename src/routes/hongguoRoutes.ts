import axios from "axios";
import zlib from "zlib";
import { gzipSync } from "node:zlib";
import express, { type Request, type Response } from "express";

const USER_AGENT =
  "com.phoenix.read/74332 (Linux; U; Android 14; zh_CN; BVL-AN00; Build/UKQ1.230917.002;tt-ok/3.12.13.20)";
const ACCEPT = "application/json; charset=utf-8,application/x-protobuf";

type CapturedSignature = Partial<
  Record<"x-khronos" | "x-ladon" | "x-argus" | "x-gorgon" | "x-medusa", string>
>;

const CAPTURED_SIGNATURES = {
  subscribeList: {
    "x-khronos": "1796406422",
    "x-ladon": "axL8lg==",
    "x-argus": "lvwSaw==",
    "x-gorgon": "8404f0b74001fbabe18c4b802615e7e5bee8426ab22bf2e8d686",
    "x-medusa":
      "lfwSa2EUTZFBK85QQNbaG8Ezc3P7ugABExWtr+RaA5kDGGjan8lDZ12HCYkRMZ1CC4SOZQv2aF1rZDXKgbFTsfKrGShSjNzj7UeDTbrMfTR5UtrfgTUFFfyQSBYYPQUdrzDNuvfsOygGQq4NaE2JQ/eczw5G7ld7fhc5Fihws/tWn/gmjezaANhFCGr0nGLU+VAPaCPrGMe1feMJE/cXWmXhLpeJKCGuWb8tbbzN7ooeiKxLFBhaPX1c9052iTkyqHtAR1DzIGWFijl1LfA6lFCQ/LxiTWaAkj2vuR9u0mTl1zmSGyfVGeGHMarPVApttV1btT8j5MRJEtgkrBm2HZ5RLVzY6K8Qjy0s9oROvNvrQplCJ78mqr8K9mpVQ7cz5o2pnnplmcJ5sif26D/1cHznKmnzubzXYarRGjRfm3B/8HCM+7G0hi+ias6P3noZlV5pIfS+nOiwltjWrLxpxrph3ogm1hzA0ipVQH2qRqljAsqOXFsufxqxM4jUWeHfN7Af5EEAxwi6x8ZfLi+z3RsmIta5M/rMAoMREepuYKPSxfSd8P3usyeCAKJbiXjSlBUtMXJicPclSfxxQoQNCmyeYQIj6Fagm8aaJt00wmQZFpLeCtqY3K47eIpOXOBlI9rqSc6ht5jb6W7MX/gtJXqxtEKRmBcgGh6hwoVkiYJqSHBxycUNfY1eT1PVTONtzQOJUMlThSpJWjJQjmGJRA4ybqZ1WFHTUlnRSZF/QeoXhpGvBtbQE7jmE7GDy4QNj0OWKPG5zmkkN2nsPFP9CBwie5TB9VNxk0fCPsU6L6UT6TwJ/om/Wm7o0vOyDk3StwmqastRR2EsTp//6V4U+bMCepqztflKvVzsmGU1p8u4CmkfS+rmDEP6JZsmAsmEbf2CzsxMYSz6UQCOwVbaK7ItUlse9uFKWDop/CHk2U3x3ar/f43//3+MvxBi",
  },
  categoryList: {
    "x-khronos": "1796410807",
    "x-ladon": "axMNtw==",
    "x-argus": "tw0Taw==",
    "x-gorgon": "8404a89440016479a132305faad3f74e2ea53143770bed05f8c7",
    "x-medusa":
      "tA0Ta0DlTJFg2s9QYSfbG+DCcnM+zQAB+jWv5VQPAVeAOHytGNVgDesuvjsfpnsV7/0yir3vQowQbdvKBPVaNn9JhpytiSMCqi33SFsqq577FMBlnHgsMZeE9tt6KEDHzUvCUa53NevRjMW3gRl69RGj9HlW1/gd+pvA0G+5xSuoEwSAZr8fXHtx2Vkla5x8z419EF/aZ/g8oshK0QYx5MkcYbf9cNjwlDGk22Q5klMM2TxnSdQSl1mKnUK1KuVV0UIv8mrex7q86bZ1XrzzbB01jlC2ORHADuW8N8pdy8AapcLiTzUOS1zZk+fksV9PIsfSTrD1tyK9uM/aa5l25G/kI3xkl7PDE2cMcFg2G3EfqCCkOiVrFVOari2Hka0Zt60n597tlYi2Y6Fjs7+vKHxMfpADkHdgfArOZDhArbe0lBTV1RJqBCb0qbn5Ly63IAUvBqYHtYhdkF20byV0/rX1W6+rP+RNr1DUIQ93hVNKkrCCdo2pdVzpVbhScbJbOZS9u24QrSBePOsZgbsuiFJe9CIT+1J1LP67jfWoONmoyjk1aX8FzZa2T5VURPiVcEreqG40XT2HJM5E4VuPh9DahNcHw9LOrknwVHE/paAkflS6ZMky14mIJzA/2/EXOjwotNAWymWBT6dZBLzlj+oPZhMdhiX7AcSbJYNcDfgZDTUnfa8cS5/QZU7eKJbivWbBLMPK6O/vn6PDqwV2y3lrE7k3a4CD/Nla8fIemC9eYWuR6M4cG5X3BpkrD/xHj0NxznSUMbD3LwLBhSIvccNSjLLTzVRlF4ljmgUy13lwWxu7yaxxUtg1eTugF9h94oWZgmLEj/8njIikatSb1VJId1LWIQSQ2ejJems/dwGzu/v7Il2izjBni/Punku/treAqDMH1E6wihdEtfprSIMd/lpBxRwljUvTPzPUIlvC9nJC89mkk6ZfZzPSWjxWgETjyvBi6vmELSxHTQVRSE033YJdr6H5P7j/+T+5v9iZ",
  },
  videoModel: {
    "x-khronos": "1796414484",
    "x-medusa":
      "ERwTazlXXKFdaR4oK6m9RzZx3z0n4AABPspgjiaSA4+COJHwGuVyexkaAtc1FtOI31YcAZWrlFz5fdVhUkpn7q0oSzRKB5dYiSrLZ1WasvCaIM+nllvjdt4kc7tlxnM2yfC8+QV86eEMQfkCfleW2gAoNzUPYdsS7BoKNpb+2/q1veblupsjeBfVcvMOoEEekpu8E6BjWvgdDzj3lBUJpSp2+BIV1DtNKohiFQ5vHEEgqX9LDZxpXAYEiL7W2MZ8EBKrork/nysW2NFbVsa4iwa/uhH+3gGLlqAhjPNCCX+pGzCwT9xqmaHNx8eRZdypVPlulpnsfLQtUL2tiWQZXrx1MwJXQdRQyFy4aIihOOiYdzdz+LicNDnBDSziPsxeueKuXHgO5FiPLMK/63ZVIrqupQXk9SzvcEfNyVeOdEJ+GTjpSU2xkyrbOgSH/GbrIwQSTax/qunMI00mxDX3mgzThGNqxZkMOqywGA1ZWfZe9NriepBI2DUQtqR4Vye36e6txZfBJyZWw6lkTJYdcFWG5BFh++nbZTuzgvLrcPeD0hx6WRwuPvEErmeqdFRVgvReeXeoLEpEzcQY0MCI8fFO5ZaNOjQkP8wJTGQbt9EfvaOLm2Z6ktCRFN+Hu7GlddLT/tcy//7XMv8l6Q==",
  },
  bookDetail: {
    "x-khronos": "1796408280",
    "x-ladon": "axMD2A==",
    "x-argus": "2AMTaw==",
    "x-gorgon": "8404e2d1400149bfaa24b2bfef2637286779d71228f37b65ae53",
    "x-medusa":
      "2wMTay/rTJEP1M9QDinbG4/McnMCzAAB+TXc3EfYAUSLGBpi8L1xF2skCYu/YOFcZ+Dn4AvAAdSbnoKfHYYs1jwgGz/hL+e67q/mJMrT86eTBa0DC64ci75iMH/03OxCrC8XtbAxtLVw9KTTV5HgU5aZBxvDHinxpRdDLN7GUpPuheNcn6kAM6sTrHn2wskhdobI2A9pR5RVIHfUuIKYQ5fjxAS/8cv6Pr4SEbf6sMgCYTNF8kXBV6V0gRtuibv5azhlE8kI0pzQQOsJGPYXSgN5RiZnZOczVS6QU2PBbSu6wAM+oVCVoJfrl83Cp+fKh0nP/iBrws8jLacAbUi1vSHCIXVUSHtrW28P8xwObu8JCMP6knEt7H4smuM2Km9dnawbtKTuGZ9GFohTtcXH8MSpSVh7HpOErxnOfGU81VRCg2FLR1rdpIwsGq/QsBp1yRh1P6kN2NN3r1L5OIwDdKgDjlT7Hos1suy5kEFo7ptKd9XR2MvxgkVI1hxUI6r5Bp4KAoXEHwqg5Hvf4qYxXawbgPLCX2L3cFJ8Yf1Y0uBxCIR3wDashDsPJzB5WWA1LM4yWtEWnOQtCFqp4u0SWXWMh6O2uTXQAgxuaC/qyGpszYJGKjhd+It4VrX5A93NqgruSqZoe+FtsJlMy6+DnnBzAL1xtAOwov5WScFU/OCcW7SWLBwmAqme9+LBKhX8wfDIdVY+uST72MhB74/zv7l7A6htCHEUIkZVUMBRUSKsoWLQOf7mCL7fXZ5JMP0aHpsB0Ehf5X7koFhEH6Hxev3e3AlRYKuMFpVwXX+F4MYbTbblTIShcMu+fZg5RBjye1ITxrWhoEkCZUQCKODQ9Jd8cXCcKX61XRi6egPXHhYDjWJOLIPL5m3R6pB0VjXDWnsGaK9BZ8b7MnaiqZ4Y8Cz42hCfQqHpSwFvSRezTY1/IdD+V0z//ldNvzWH",
  },
  bookBySeries: {
    "x-khronos": "1796415615",
    "x-ladon": "axMgfw==",
    "x-argus": "fyATaw==",
    "x-gorgon": "840438a2400115d0ae1735a5188d718e3f833f2d275f2d1ded34",
    "x-medusa":
      "fCATa4jITJGo989QqQrbGyjvcnNsCgABvjVDPgOQAVCIOE+NSz7ri0EduYOPm/+843nwO9fgxaEGEowUwdh0yCJWBq7sPEo06n6KujyljJRakKdyYZN/spp+hbpMJ7XaG6grGiGsW7RdKWuEothXyAzFYR+im0+xAlr3+ij6pH2IOZKSqQyCph4pShfLYj2QDmJSzDNvvyOLPbx22TRJ+QoKsbfsTqc1XFz0laDRNhlbWPob/BHIHhMU1pIjcyBQUuwPbXXo8pQZ4T4GzARNtJfuJw+XqLQbZZ4sav6KDeAnRxW4NktjIeYUr1OWqr1SLq5sYc9xXeMEyvDA117ln3T4gF/dRGhHoq0YOPh03aq3PgTBp/CvJn0ky3rgxt6/URq01LOYpffIT+W0oFQ/6yV2PNrEJaMt+PsSZPhTXPFWkGzWbblsI9ZeesU9zTJpfTx6uAQLdkpoYYe//p1i24lpkKB73oKV/SqR72wN0Ob5D/omaaA8LnIEptLmy9gJLJRCstwdukJqC4Q4IRz7Fg1UwqCi9KgPMYjDmBzHA6qWI3k05DeFg1jbpJg3O9mz3bFd3bhnwkpEs5stUr+u5Lg3I00RIO9QzXYYkJGZ3nqDMmjX49F+3xYtfVDiUllvWOfh9kPFRlrJ5QSaA17k+3JnzlrrEKJu1zcDTXJe5XVuFCbAlZ1KU2VwVNI2HOyJ4T7HMpgfYf6igv8HAb4fVO1+2ZKz5ouAB0Vr1Mjw9Ry5p5Jp8Rfn6W0n7l+FvVnlpM8HPVVu9owCWQjLfSh3zfWBULk7CrbjCWkYSxmbpuCzVji9M34tW3jv/PegugThKbzOmwYmzCdGxBSRARkrLfk/660luHMCsZSW20vpDodwNT2XkWrmee6bFc5wFyPi5aaimPd5lv4rMwSOCq79cXw/3DvdO5rPOdwdl/bkn9VDjf/9D9f//Q6XXnQ=",
  },
} satisfies Record<string, CapturedSignature>;

type UpstreamFetch = typeof fetch;

function appQuery(cdid: string, language = "zh") {
  return {
    ac: "wifi",
    aid: "8662",
    app_name: "novelread",
    channel: "update_64",
    compliance_status: "0",
    device_brand: "honor",
    device_platform: "android",
    device_type: "BVL-AN00",
    dpi: "460",
    dragon_device_type: "phone",
    host_abi: "arm64-v8a",
    is_android_pad_screen: "0",
    language,
    manifest_version_code: "74332",
    os: "android",
    os_api: "34",
    os_version: "14",
    player_so_load: "1",
    pv_player: "74332",
    resolution: "1280*2800",
    ssmix: "a",
    update_version_code: "74332",
    version_code: "74332",
    version_name: "7.4.3.32",
    cdid,
    ts: "1796410807",
    _rticket: "1796410807037",
  };
}

function buildUrl(
  host: string,
  path: string,
  params: Record<string, string>,
): URL {
  const url = new URL(`https://${host}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const now = Date.now();
  url.searchParams.set("ts", Math.floor(now / 1000).toString());
  url.searchParams.set("_rticket", now.toString());
  return url;
}

function requestHeaders(signature?: CapturedSignature): Headers {
  const headers = new Headers({
    "User-Agent": USER_AGENT,
    Accept: ACCEPT,
    "x-xs-from-web": "0",
    "sdk-version": "2",
    "passport-sdk-version": "5051452",
    "x-vc-bdturing-sdk-version": "4.0.3.cn",
    "x-ss-dp": "8662",
    lc: "101",
  });
  headers.set("x-khronos", Math.floor(Date.now() / 1000).toString());
  headers.set("x-ss-req-ticket", Date.now().toString());
  for (const [key, value] of Object.entries(signature ?? {})) {
    headers.set(key, value);
  }
  return headers;
}

async function proxy(
  res: Response,
  fetchImpl: UpstreamFetch,
  url: URL,
  init?: RequestInit,
): Promise<void> {
  try {
    const upstreamResponse = await fetchImpl(url, init);
    const body = Buffer.from(await upstreamResponse.arrayBuffer());
    const contentType = upstreamResponse.headers.get("content-type");
    if (contentType) res.setHeader("content-type", contentType);
    res.status(upstreamResponse.status).send(body);
  } catch (error) {
    console.error("[Hongguo] Upstream request failed:", error);
    res.status(502).json({ error: "Không thể kết nối tới Hongguo API." });
  }
}

function requiredId(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const id = String(value).trim();
  return id.length > 0 ? id : undefined;
}

function nonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

export function createHongguoRouter(fetchImpl: UpstreamFetch = fetch) {
  const router = express.Router();

  router.get("/get-list", async (_req: Request, res: Response) => {
    try {
      const response = await axios.get(
        "https://api5-normal-lq.fqnovel.com/reading/user/subscribe/list/v1/",
        {
          params: {
            ac: "wifi",
            aid: 8662,
            app_name: "novelread",
            channel: "update_64",
            compliance_status: 0,
            device_brand: "honor",
            device_platform: "android",
            device_type: "BVL-AN00",
            dpi: 460,
            dragon_device_type: "phone",
            host_abi: "arm64-v8a",
            is_android_pad_screen: 0,
            language: "zh",
            manifest_version_code: 74332,
            os: "android",
            os_api: 34,
            os_version: 14,
            player_so_load: 1,
            pv_player: 74332,
            resolution: "1280*2800",
            ssmix: "a",
            update_version_code: 74332,
            version_code: 74332,
            version_name: "7.4.3.32",
            cdid: "ee5a45f6-cfc6-4e5f-bcf9-b6c481187c9e",
            order_experiment: "descend",
            offset: 0,
            active_panel: 5,
            session_id: "",
            version: 0,
            gender_type: 2,
            tab_type: 5,
            filter_type: "gender",
            subscribe_list_opt: 0,
            tab_style: 2,
            need_calendar_schema: true,
            user_is_login: 0,

            // Hard-code
            ts: 1796406422,
            _rticket: 1796406422870,
          },

          headers: {
            "User-Agent":
              "com.phoenix.read/74332 (Linux; U; Android 14; zh_CN; BVL-AN00; Build/UKQ1.230917.002;tt-ok/3.12.13.20)",

            Accept: "application/json; charset=utf-8,application/x-protobuf",

            "x-xs-from-web": "0",
            "x-ss-req-ticket": "1796406422870",
            "sdk-version": "2",
            "passport-sdk-version": "5051452",
            "x-vc-bdturing-sdk-version": "4.0.3.cn",

            // Hard-code
            "x-khronos": "1796406422",
            "x-ladon": "axL8lg==",
            "x-argus": "lvwSaw==",
            "x-gorgon": "8404f0b74001fbabe18c4b802615e7e5bee8426ab22bf2e8d686",

            "x-helios": "NoAhcMuYSyf7lHEhAb4VPDYr6UPwEPEjdWls8YOuCdHcJtQQ",

            "x-medusa":
              "lfwSa2EUTZFBK85QQNbaG8Ezc3P7ugABExWtr+RaA5kDGGjan8lDZ12HCYkRMZ1CC4SOZQv2aF1rZDXKgbFTsfKrGShSjNzj7UeDTbrMfTR5UtrfgTUFFfyQSBYYPQUdrzDNuvfsOygGQq4NaE2JQ/eczw5G7ld7fhc5Fihws/tWn/gmjezaANhFCGr0nGLU+VAPaCPrGMe1feMJE/cXWmXhLpeJKCGuWb8tbbzN7ooeiKxLFBhaPX1c9052iTkyqHtAR1DzIGWFijl1LfA6lFCQ/LxiTWaAkj2vuR9u0mTl1zmSGyfVGeGHMarPVApttV1btT8j5MRJEtgkrBm2HZ5RLVzY6K8Qjy0s9oROvNvrQplCJ78mqr8K9mpVQ7cz5o2pnnplmcJ5sif26D/1cHznKmnzubzXYarRGjRfm3B/8HCM+7G0hi+ias6P3noZlV5pIfS+nOiwltjWrLxpxrph3ogm1hzA0ipVQH2qRqljAsqOXFsufxqxM4jUWeHfN7Af5EEAxwi6x8ZfLi+z3RsmIta5M/rMAoMREepuYKPSxfSd8P3usyeCAKJbiXjSlBUtMXJicPclSfxxQoQNCmyeYQIj6Fagm8aaJt00wmQZFpLeCtqY3K47eIpOXOBlI9rqSc6ht5jb6W7MX/gtJXqxtEKRmBcgGh6hwoVkiYJqSHBxycUNfY1eT1PVTONtzQOJUMlThSpJWjJQjmGJRA4ybqZ1WFHTUlnRSZF/QeoXhpGvBtbQE7jmE7GDy4QNj0OWKPG5zmkkN2nsPFP9CBwie5TB9VNxk0fCPsU6L6UT6TwJ/om/Wm7o0vOyDk3StwmqastRR2EsTp//6V4U+bMCepqztflKvVzsmGU1p8u4CmkfS+rmDEP6JZsmAsmEbf2CzsxMYSz6UQCOwVbaK7ItUlse9uFKWDop/CHk2U3x3ar/f43//3+MvxBi",

            "x-ss-dp": "8662",
            lc: "101",
            "x-reading-request": "1796406422868-1974723337",
          },
        },
      );

      res.json(response.data);
    } catch (error: any) {
      console.error(error.response?.data ?? error);

      res.status(500).json({
        success: false,
        error: error.message,
        response: error.response?.data,
      });
    }
  });

  router.post("/get-list", async (req: Request, res: Response) => {
    const limit = nonNegativeInteger(req.body?.limit || 20);
    const offset = nonNegativeInteger(req.body?.offset || 0);

    if (limit === undefined || offset === undefined) {
      res.status(400).json({
        error: "Body cần có limit và offset là số nguyên không âm.",
      });
      return;
    }

    try {
      const body = JSON.stringify({
        client_req_type: 3,
        filter_ids: "",
        limit,
        need_selector_panel: false,
        offset,
        req_scene: "default",
        req_type: "only_content",
        select_items: {
          category_dim_epoch: [],
          category_dim_role: [],
          category_dim_theme: [],
          creation_status: [],
          duration: [],
          gender: [],
          genre: [],
          online_time: [],
          sort: ["hot_score"],
        },
        session_id: "",
      });

      const response = await axios.post(
        "https://api5-normal-sinfonlineb.fqnovel.com/reading/distribution/category/landpage/v1/",
        body,
        {
          params: {
            ac: "wifi",
            aid: 8662,
            app_name: "novelread",
            channel: "update_64",
            compliance_status: 0,
            device_brand: "honor",
            device_platform: "android",
            device_type: "BVL-AN00",
            dpi: 460,
            dragon_device_type: "phone",
            host_abi: "arm64-v8a",
            is_android_pad_screen: 0,
            language: "zh",
            manifest_version_code: 74332,
            os: "android",
            os_api: 34,
            os_version: 14,
            player_so_load: 1,
            pv_player: 74332,
            resolution: "1280*2800",
            ssmix: "a",
            update_version_code: 74332,
            version_code: 74332,
            version_name: "7.4.3.32",
            cdid: "8d0c5317-1505-439d-adb7-aa9535c13889",
            openudid: "af90b43bc8a054b3",
            iid: "1861888864959019",
            device_id: "1861888864954923",
            klink_egdi:
              "AAITyZ1g9PXFmCq_2A84LVioCWqt7rUN2hvvVAmJX1QGN0EcH7Ala79N",

            // hard-code
            ts: 1796410807,
            _rticket: 1796410807037,
          },

          headers: {
            "User-Agent":
              "com.phoenix.read/74332 (Linux; U; Android 14; zh_CN_#Hans; BVL-AN00; Build/UKQ1.230917.002;tt-ok/3.12.13.20)",

            Accept: "application/json; charset=utf-8,application/x-protobuf",

            "x-xs-from-web": "0",
            "x-ss-req-ticket": "1796410807037",
            "sdk-version": "2",
            "passport-sdk-version": "5051452",
            "x-vc-bdturing-sdk-version": "4.0.3.cn",

            // hard-code
            "x-khronos": "1796410807",
            "x-ladon": "axMNtw==",
            "x-argus": "tw0Taw==",
            "x-gorgon": "8404a89440016479a132305faad3f74e2ea53143770bed05f8c7",

            "x-helios": "EJQ06hiwZ/hAvm6kyw4bpvXEM9ZLXc9nM6ITmOCCECMNtnJJ",

            "x-medusa":
              "tA0Ta0DlTJFg2s9QYSfbG+DCcnM+zQAB+jWv5VQPAVeAOHytGNVgDesuvjsfpnsV7/0yir3vQowQbdvKBPVaNn9JhpytiSMCqi33SFsqq577FMBlnHgsMZeE9tt6KEDHzUvCUa53NevRjMW3gRl69RGj9HlW1/gd+pvA0G+5xSuoEwSAZr8fXHtx2Vkla5x8z419EF/aZ/g8oshK0QYx5MkcYbf9cNjwlDGk22Q5klMM2TxnSdQSl1mKnUK1KuVV0UIv8mrex7q86bZ1XrzzbB01jlC2ORHADuW8N8pdy8AapcLiTzUOS1zZk+fksV9PIsfSTrD1tyK9uM/aa5l25G/kI3xkl7PDE2cMcFg2G3EfqCCkOiVrFVOari2Hka0Zt60n597tlYi2Y6Fjs7+vKHxMfpADkHdgfArOZDhArbe0lBTV1RJqBCb0qbn5Ly63IAUvBqYHtYhdkF20byV0/rX1W6+rP+RNr1DUIQ93hVNKkrCCdo2pdVzpVbhScbJbOZS9u24QrSBePOsZgbsuiFJe9CIT+1J1LP67jfWoONmoyjk1aX8FzZa2T5VURPiVcEreqG40XT2HJM5E4VuPh9DahNcHw9LOrknwVHE/paAkflS6ZMky14mIJzA/2/EXOjwotNAWymWBT6dZBLzlj+oPZhMdhiX7AcSbJYNcDfgZDTUnfa8cS5/QZU7eKJbivWbBLMPK6O/vn6PDqwV2y3lrE7k3a4CD/Nla8fIemC9eYWuR6M4cG5X3BpkrD/xHj0NxznSUMbD3LwLBhSIvccNSjLLTzVRlF4ljmgUy13lwWxu7yaxxUtg1eTugF9h94oWZgmLEj/8njIikatSb1VJId1LWIQSQ2ejJems/dwGzu/v7Il2izjBni/Punku/treAqDMH1E6wihdEtfprSIMd/lpBxRwljUvTPzPUIlvC9nJC89mkk6ZfZzPSWjxWgETjyvBi6vmELSxHTQVRSE033YJdr6H5P7j/+T+5v9iZ",

            "x-ss-stub": "38743835B6B9B3B3165CEAC57C92DA8A",

            Cookie:
              "passport_csrf_token=; passport_csrf_token_default=; store-region=kh; store-region-src=did; install_id=1861888864959019; ttreq=1$409e8e47f4796b10dd84b4b4359df45b5769bb96",

            "Content-Type": "application/json; charset=utf-8",
          },
        },
      );

      res.json(response.data);
    } catch (error: any) {
      console.error(error.response?.data ?? error);

      res.status(500).json({
        success: false,
        error: error.message,
        response: error.response?.data,
      });
    }
  });

  router.get("/video-model-data", async (req: Request, res: Response) => {
    const videoId = requiredId(req.query.video_id);
    if (!videoId) {
      res.status(400).json({ error: "Thiếu video_id." });
      return;
    }

    const params = {
      aid: "8662",
      app_name: "novelread",
      version_code: "74332",
      version_name: "7.4.3.32",
      channel: "vivo_8662_64",
      device_platform: "android",
      device_type: "PGT-AN10",
      os_version: "12",
      update_version_code: "74332",
      iid: "1861888864959019",
      cdid: "8d0c5317-1505-439d-adb7-aa9535c13889",
      device_id: "1861888864954923",
      video_id: videoId,
      video_id_type: "0",
      device_level: "1",
      need_all_video_definition: "1",
      need_mp4_align: "0",
      use_os_player: "0",
      video_platform: "1024",
      source: "0",
      from_video_id: "",
    };
    const headers = requestHeaders(CAPTURED_SIGNATURES.videoModel);
    headers.set("x-tt-store-region", "cn");
    headers.set("x-tt-store-region-src", "uid");

    await proxy(
      res,
      fetchImpl,
      buildUrl(
        "api5-normal-sinfonlineb.fqnovel.com",
        "/reading/bookapi/video_tab/multi_video_model/v1/",
        params,
      ),
      { headers },
    );
  });

  router.get("/book-detail", async (req: Request, res: Response) => {
    const bookId = requiredId(req.query.book_id);
    if (!bookId) {
      res.status(400).json({ error: "Thiếu book_id." });
      return;
    }

    const params = {
      ...appQuery("ee5a45f6-cfc6-4e5f-bcf9-b6c481187c9e"),
      language: "zh",
      book_id: bookId,
      bookstore_tab: "0",
      bookstore_tab_type: "0",
      current_chapter_num: "0",
      from: "detail_page_more_related",
      is_horizontal_screen: "false",
      limit: "0",
      need_personal_recommend: "1",
      offset: "0",
      post_id: "0",
      scene: "10",
      total_chapter_num: "0",
    };

    await proxy(
      res,
      fetchImpl,
      buildUrl("api5-normal-lq.fqnovel.com", "/reading/bookapi/plan/v", params),
      { headers: requestHeaders(CAPTURED_SIGNATURES.bookDetail) },
    );
  });

  function gzipJson(data: unknown): Buffer {
    const minifiedJson = JSON.stringify(data);
    const jsonBuffer = Buffer.from(minifiedJson, "utf8");
    return zlib.gzipSync(jsonBuffer);
  }

  router.post("/book-by-series-id", async (req: Request, res: Response) => {
    const seriesId = requiredId(req.body?.series_id);

    if (!seriesId) {
      res.status(400).json({
        error: "Thiếu series_id.",
      });
      return;
    }

    const bodyObject = {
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
      series_id: String(seriesId),
    };

    const gzippedBody = gzipJson(bodyObject);

    try {
      const response = await axios.post(
        "https://api5-normal-sinfonlinec.fqnovel.com/novel/player/video_detail/v1/",
        gzippedBody,
        {
          params: {
            ac: "wifi",
            aid: 8662,
            app_name: "novelread",
            channel: "update_64",
            compliance_status: 0,
            device_brand: "honor",
            device_platform: "android",
            device_type: "BVL-AN00",
            dpi: 460,
            dragon_device_type: "phone",
            host_abi: "arm64-v8a",
            is_android_pad_screen: 0,
            language: "zh",
            manifest_version_code: 74332,
            os: "android",
            os_api: 34,
            os_version: 14,
            player_so_load: 1,
            pv_player: 74332,
            resolution: "1280*2800",
            ssmix: "a",
            update_version_code: 74332,
            version_code: 74332,
            version_name: "7.4.3.32",
            cdid: "ee5a45f6-cfc6-4e5f-bcf9-b6c481187c9e",

            ts: 1796415615,
            _rticket: 1796415615695,
          },

          headers: {
            "User-Agent":
              "com.phoenix.read/74332 (Linux; U; Android 14; zh_CN; BVL-AN00; Build/UKQ1.230917.002;tt-ok/3.12.13.20)",

            Accept: "application/json; charset=utf-8,application/x-protobuf",

            "x-xs-from-web": "0",
            "x-ss-req-ticket": "1796415615695",
            "sdk-version": "2",
            "passport-sdk-version": "5051452",
            "x-vc-bdturing-sdk-version": "4.0.3.cn",

            "x-khronos": "1796415615",
            "x-ladon": "axMgfw==",
            "x-argus": "fyATaw==",
            "x-gorgon": "840438a2400115d0ae1735a5188d718e3f833f2d275f2d1ded34",

            "x-helios": "ORvAnKWjP9ow6vqFP7m24L8TwLP9AaRaHvwkrYu7pzPHAQji",

            "x-medusa":
              "fCATa4jITJGo989QqQrbGyjvcnNsCgABvjVDPgOQAVCIOE+NSz7ri0EduYOPm/+843nwO9fgxaEGEowUwdh0yCJWBq7sPEo06n6KujyljJRakKdyYZN/spp+hbpMJ7XaG6grGiGsW7RdKWuEothXyAzFYR+im0+xAlr3+ij6pH2IOZKSqQyCph4pShfLYj2QDmJSzDNvvyOLPbx22TRJ+QoKsbfsTqc1XFz0laDRNhlbWPob/BHIHhMU1pIjcyBQUuwPbXXo8pQZ4T4GzARNtJfuJw+XqLQbZZ4sav6KDeAnRxW4NktjIeYUr1OWqr1SLq5sYc9xXeMEyvDA117ln3T4gF/dRGhHoq0YOPh03aq3PgTBp/CvJn0ky3rgxt6/URq01LOYpffIT+W0oFQ/6yV2PNrEJaMt+PsSZPhTXPFWkGzWbblsI9ZeesU9zTJpfTx6uAQLdkpoYYe//p1i24lpkKB73oKV/SqR72wN0Ob5D/omaaA8LnIEptLmy9gJLJRCstwdukJqC4Q4IRz7Fg1UwqCi9KgPMYjDmBzHA6qWI3k05DeFg1jbpJg3O9mz3bFd3bhnwkpEs5stUr+u5Lg3I00RIO9QzXYYkJGZ3nqDMmjX49F+3xYtfVDiUllvWOfh9kPFRlrJ5QSaA17k+3JnzlrrEKJu1zcDTXJe5XVuFCbAlZ1KU2VwVNI2HOyJ4T7HMpgfYf6igv8HAb4fVO1+2ZKz5ouAB0Vr1Mjw9Ry5p5Jp8Rfn6W0n7l+FvVnlpM8HPVVu9owCWQjLfSh3zfWBULk7CrbjCWkYSxmbpuCzVji9M34tW3jv/PegugThKbzOmwYmzCdGxBSRARkrLfk/660luHMCsZSW20vpDodwNT2XkWrmee6bFc5wFyPi5aaimPd5lv4rMwSOCq79cXw/3DvdO5rPOdwdl/bkn9VDjf/9D9f//Q6XXnQ=",

            "x-ss-stub": "71BDEA33C1608C702C00E6E42ADB8FBB",

            "x-ss-dp": "8662",

            lc: "101",

            "x-reading-request": "1796415615695-960027763",

            "Content-Type": "application/json; charset=utf-8",

            "Content-Encoding": "gzip",

            "Content-Length": Buffer.byteLength(gzippedBody).toString(),
          },
        },
      );

      res.json(response.data);
    } catch (error: any) {
      res.status(500).json({
        error: error.message,
        response: error.response?.data,
      });
    }
  });

  router.post(
    "/book-details-by-series-id",
    async (req: Request, res: Response) => {
      const seriesId = requiredId(req.body?.series_id);
      if (!seriesId) {
        res.status(400).json({
          error: "Thiếu series_id.",
        });
        return;
      }

      try {
        // tái sử dụng endpoint nội bộ của bạn
        const response = await axios.post(
          "http://localhost:3000/api/hongguo/book-by-series-id",
          {
            series_id: seriesId,
          },
        );

        const bookInfo = response.data?.data?.video_relate_book?.book_info;

        if (!bookInfo) {
          res.status(404).json({
            error: "Không tìm thấy book_info.",
          });
          return;
        }

        res.json(bookInfo);
      } catch (error: any) {
        console.error("Error fetching book details by series_id:", error);
        res.status(500).json({
          error: error.message,
          response: error.response?.data,
        });
      }
    },
  );

  return router;
}
