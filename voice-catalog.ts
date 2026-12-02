export interface VoiceDefinition {
  id: string;
  modelId: string;
  speakerId?: number;
  name: string;
  tag: string;
  gender: "female" | "male" | "neutral";
  description: string;
  sampleText: string;
  recommended: boolean;
  engine?: "piper" | "vieneu" | "supertonic";
  region?: string;
  style?: string;
}

export const DEFAULT_MODEL = "local:hoaimy-vietnamese-vi-medium-ljkjhi";
export const CSA_VOICE_MODEL_ID = "local:vi_VN-csa-voice-piper-v3-medium";

// Mapping from local model ID to corresponding .onnx file(s) in /models directory
export const LOCAL_MODEL_FILES: Record<string, string | string[]> = {
  "local:hoaimy-vietnamese-vi-medium-ljkjhi":
    "hoaimy-vietnamese-vi-medium-ljkjhi.onnx",
  "local:hoaimy-vietnamese-vi-congchualong":
    "hoaimy-vietnamese-vi-congchualong.onnx",
  "local:hoaimy-vietnamese-vi-nmh19xx": "hoaimy-vietnamese-vi-nmh19xx.onnx",
  "local:banmai": "banmai.onnx",
  "local:thanh-nien-tu-tin-vietnamese-vi-medium":
    "thanh-nien-tu-tin-vietnamese-vi-medium.onnx",
  "local:vietthao3886": "viet-thao-vietnamese-vi-medium.onnx.json",
  "local:huyenngoc-vietnamese-vi-medium-ljkjhi": [
    "huyenngoc-vietnamese-vi-medium-ljkjhi.onnx",
    "voices_huyenngoc.onnx",
  ],
  "local:duy-onyx-vietnamese-vi-medium": [
    "duy-onyx-vietnamese-vi-medium.onnx",
    "vi-Duy Onyx (new).onnx",
  ],
  "local:doanhdoanh-vietnamese-vi-congchualong": [
    "doanhdoanh.onnx",
    "doanhdoanh-vietnamese-vi-congchualong.onnx",
  ],
  "local:dungdien-vietnamese-vi-congchualong": [
    "dungdien.onnx",
    "dungdien-vietnamese-vi-congchualong.onnx",
  ],
  "local:yan3d-vietnamese-vi-medium": [
    "yan3d-vietnamese-vi-medium.onnx",
    "yannew.onnx",
  ],
  "local:ngoc-ngan-vietnamese-vi-medium": [
    "ngocngan3701.onnx",
    "ngoc-ngan-vietnamese-vi-medium.onnx",
  ],
  "local:ngochuyen-vietnamese-vi-medium": [
    "ngochuyen.onnx",
    "ngochuyen-vietnamese-vi-medium.onnx",
  ],
  "local:ngo_khong_voice_1792842474657": "ngo_khong_voice_1792842474657.onnx",
  "local:uslt_ngo_khong_1792855293763": "uslt_ngo_khong_1792855293763.onnx",
  "local:news-flash-tr52_1794223720081": "news-flash-tr52_1794223720081.onnx",
  "local:news-flash-tr56_1794327616307": "news-flash-tr56_1794327616307.onnx",
  "local:news-flash-tr57_1794394913177": "news-flash-tr57_1794394913177.onnx",
  "local:kevinha_21": "kevinha_21.onnx",
  "local:kevinha_28": "kevinha_28.onnx",
  "local:kevinha_38": "kevinha_38.onnx",
  "local:kevinha_42": "kevinha_42.onnx",
  "local:kevinha_55": "kevinha_55.onnx",
  "local:kevinha_75": "kevinha_75.onnx",
  "local:kevinha_88": "kevinha_88.onnx",
  [CSA_VOICE_MODEL_ID]: "vi_VN-csa-voice-piper-v3-medium.onnx",
};

export const AVAILABLE_MODELS: VoiceDefinition[] = [
  {
    id: DEFAULT_MODEL,
    modelId: DEFAULT_MODEL,
    name: "Hoài My (Khuyên Dùng)",
    tag: "Nữ · Miền Bắc · Chuẩn & Truyền cảm (Offline)",
    gender: "female",
    description:
      "Giọng đọc nữ tự nhiên, tròn vành rõ chữ, âm sắc ấm áp và biểu cảm tự nhiên.",
    sampleText:
      "Xin chào, tôi là Hoài My. Rất hân hạnh được đồng hành cùng bạn với công nghệ Piper TTS.",
    recommended: true,
  },
  {
    id: "local:hoaimy-vietnamese-vi-congchualong",
    modelId: "local:hoaimy-vietnamese-vi-congchualong",
    name: "Hoài My (Phiên bản Dịu êm)",
    tag: "Nữ · Miền Bắc · Thanh thoát, dịu dàng (Offline)",
    gender: "female",
    description:
      "Phong cách nhẹ nhàng, thư giãn, rất hợp với nội dung tản văn hoặc hướng dẫn thiền.",
    sampleText: "Chào bạn, chúc bạn một buổi tối thật bình yên và thư thái.",
    recommended: false,
  },
  {
    id: "local:hoaimy-vietnamese-vi-nmh19xx",
    modelId: "local:hoaimy-vietnamese-vi-nmh19xx",
    name: "Hoài My (Phiên bản Podcast)",
    tag: "Nữ · Miền Bắc · Trầm ấm, sâu lắng (Offline)",
    gender: "female",
    description:
      "Tông giọng đầm và ấm, phù hợp đọc sách nói, tâm sự hoặc bản tin radio.",
    sampleText:
      "Chào mừng quý thính giả đang lắng nghe chương trình radio đêm muộn.",
    recommended: false,
  },
  {
    id: "local:banmai",
    modelId: "local:banmai",
    name: "Ban Mai",
    tag: "Nữ · Miền Bắc · Trong trẻo, năng động (Offline)",
    gender: "female",
    description:
      "Giọng nữ trẻ trung, tươi sáng, thích hợp cho video tin tức ngắn và thông báo công cộng.",
    sampleText:
      "Bản tin sáng nay xin gửi tới quý vị và các bạn những tin tức mới nhất.",
    recommended: false,
  },
  {
    id: "local:thanh-nien-tu-tin-vietnamese-vi-medium",
    modelId: "local:thanh-nien-tu-tin-vietnamese-vi-medium",
    name: "Thanh Niên Tự Tin",
    tag: "Nam · Miền Bắc · Chững chạc, dõng dạc (Offline)",
    gender: "male",
    description:
      "Giọng nam dứt khoát, uy tín, phù hợp bài giảng điện tử và phóng sự tài liệu.",
    sampleText:
      "Kính chào quý vị khán giả, xin mời theo dõi nội dung chuyên đề khoa học công nghệ.",
    recommended: false,
  },
  {
    id: "local:vietthao3886",
    modelId: "local:vietthao3886",
    name: "Việt Thảo",
    tag: "Nam · Miền Nam · Hóm hỉnh, sống động (Offline)",
    gender: "male",
    description: "Âm sắc miền Nam tự nhiên, gần gũi, cuốn hút người nghe.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:huyenngoc-vietnamese-vi-medium-ljkjhi",
    modelId: "local:huyenngoc-vietnamese-vi-medium-ljkjhi",
    name: "Huyền Ngọc",
    tag: "Nữ · Miền Bắc · Tự nhiên, gần gũi (Offline)",
    gender: "female",
    description: "Âm sắc miền Bắc tự nhiên, thanh thoát, cuốn hút người nghe.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:duy-onyx-vietnamese-vi-medium",
    modelId: "local:duy-onyx-vietnamese-vi-medium",
    name: "Duy Onyx",
    tag: "Nam · Miền Bắc · Tự nhiên, gần gũi (Offline)",
    gender: "male",
    description: "Âm sắc miền Bắc nam tính, trầm ấm, biểu cảm tự nhiên.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:doanhdoanh-vietnamese-vi-congchualong",
    modelId: "local:doanhdoanh-vietnamese-vi-congchualong",
    name: "Doanh Doanh",
    tag: "Nữ · Miền Nam · Nhẹ nhàng, tự nhiên (Offline)",
    gender: "female",
    description: "Âm sắc miền Nam nữ tính, nhẹ nhàng và cuốn hút.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:dungdien-vietnamese-vi-congchualong",
    modelId: "local:dungdien-vietnamese-vi-congchualong",
    name: "Dung Dien",
    tag: "Nữ · Miền Nam · Tự nhiên, gần gũi (Offline)",
    gender: "female",
    description: "Giọng nữ miền Nam mộc mạc, gần gũi, dễ nghe.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:yan3d-vietnamese-vi-medium",
    modelId: "local:yan3d-vietnamese-vi-medium",
    name: "Yan 3D",
    tag: "Nữ · Miền Nam · Hiện đại, sống động (Offline)",
    gender: "female",
    description:
      "Âm sắc miền Nam hiện đại, sống động, thích hợp review phim & truyện tranh.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:ngoc-ngan-vietnamese-vi-medium",
    modelId: "local:ngoc-ngan-vietnamese-vi-medium",
    name: "Nguyễn Ngọc Ngạn",
    tag: "Nam · Bắc 54 / Hải ngoại · Truyền cảm (Offline)",
    gender: "male",
    description:
      "Phong cách đọc truyện đêm khuya truyền cảm, giọng Bắc 54 đặc trưng.",
    sampleText:
      "Xin kính chào quý vị thính giả đã theo dõi câu chuyện đêm nay.",
    recommended: false,
  },
  {
    id: "local:ngochuyen-vietnamese-vi-medium",
    modelId: "local:ngochuyen-vietnamese-vi-medium",
    name: "Ngọc Huyền",
    tag: "Nữ · Miền Bắc · Ngọt ngào, truyền cảm (Offline)",
    gender: "female",
    description: "Âm sắc miền Bắc trong trẻo, biểu cảm ngọt ngào.",
    sampleText:
      "Xin kính chào quý vị và các bạn đã quay trở lại với chương trình ngày hôm nay.",
    recommended: false,
  },
  {
    id: "local:news-flash-tr52_1794223720081",
    modelId: "local:news-flash-tr52_1794223720081",
    name: "News Flash v52",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam News Flash được huấn luyện riêng.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:news-flash-tr56_1794327616307",
    modelId: "local:news-flash-tr56_1794327616307",
    name: "News Flash v56",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam News Flash được huấn luyện riêng.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:news-flash-tr57_1794394913177",
    modelId: "local:news-flash-tr57_1794394913177",
    name: "News Flash v57",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam News Flash được huấn luyện riêng.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_21",
    modelId: "local:kevinha_21",
    name: "Kevin Hà v21",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_28",
    modelId: "local:kevinha_28",
    name: "Kevin Hà v28",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_38",
    modelId: "local:kevinha_38",
    name: "Kevin Hà v38",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_42",
    modelId: "local:kevinha_42",
    name: "Kevin Hà v42",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_55",
    modelId: "local:kevinha_55",
    name: "Kevin Hà v55",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_75",
    modelId: "local:kevinha_75",
    name: "Kevin Hà v75",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: "local:kevinha_88",
    modelId: "local:kevinha_88",
    name: "Kevin Hà v88",
    tag: "Nam · Miền Nam · Giọng tùy chỉnh (Offline)",
    gender: "male",
    description: "Giọng nam tùy chỉnh của Kevin Hà.",
    sampleText:
      "Ta là tông chủ Thanh Vân Tiên Tông, Phong Thanh Dương. Cẩn tuân tông chủ chi lệnh.",
    recommended: false,
  },
  {
    id: `${CSA_VOICE_MODEL_ID}:speaker-0`,
    modelId: CSA_VOICE_MODEL_ID,
    speakerId: 0,
    name: "Ngọc Lan (CSA Voice)",
    tag: "Nữ · Miền Bắc · CSA Multi-speaker (Offline)",
    gender: "female",
    description: "Giọng nữ miền Bắc của CSA Voice (speaker ID 0).",
    sampleText: "Xin chào, tôi là Ngọc Lan.",
    recommended: false,
  },
  {
    id: `${CSA_VOICE_MODEL_ID}:speaker-1`,
    modelId: CSA_VOICE_MODEL_ID,
    speakerId: 1,
    name: "Minh Anh (CSA Voice)",
    tag: "Nữ · Miền Bắc · CSA Multi-speaker (Offline)",
    gender: "female",
    description: "Giọng nữ miền Bắc của CSA Voice (speaker ID 1).",
    sampleText: "Xin chào, tôi là Minh Anh.",
    recommended: false,
  },
  {
    id: `${CSA_VOICE_MODEL_ID}:speaker-2`,
    modelId: CSA_VOICE_MODEL_ID,
    speakerId: 2,
    name: "Quang Huy (CSA Voice)",
    tag: "Nam · Miền Bắc · CSA Multi-speaker (Offline)",
    gender: "male",
    description: "Giọng nam miền Bắc của CSA Voice (speaker ID 2).",
    sampleText: "Xin chào, tôi là Quang Huy.",
    recommended: false,
  },
  {
    id: `${CSA_VOICE_MODEL_ID}:speaker-3`,
    modelId: CSA_VOICE_MODEL_ID,
    speakerId: 3,
    name: "Thu Hà (CSA Voice)",
    tag: "Nữ · Miền Bắc · CSA Multi-speaker (Offline)",
    gender: "female",
    description: "Giọng nữ miền Bắc của CSA Voice (speaker ID 3).",
    sampleText: "Xin chào, tôi là Thu Hà.",
    recommended: false,
  },
  {
    id: `${CSA_VOICE_MODEL_ID}:speaker-4`,
    modelId: CSA_VOICE_MODEL_ID,
    speakerId: 4,
    name: "Yến Nhi (CSA Voice)",
    tag: "Nữ · Miền Nam · CSA Multi-speaker (Offline)",
    gender: "female",
    description: "Giọng nữ miền Nam của CSA Voice (speaker ID 4).",
    sampleText: "Xin chào, tôi là Yến Nhi.",
    recommended: false,
    engine: "piper",
    region: "Nam",
  },

  // -------------------------------------------------------------
  // VIENEU-TTS v3 TURBO (48 kHz, Neural Vietnamese TTS)
  // -------------------------------------------------------------
  {
    id: "vieneu:minh_quan_pro",
    modelId: "vieneu:minh_quan_pro",
    name: "Minh Quân Pro (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tự nhiên (48 kHz)",
    gender: "male",
    description:
      "Giọng nam miền Bắc tự nhiên chuẩn 48 kHz của VieNeu-TTS v3 Turbo (Mặc định).",
    sampleText:
      "Xin chào, đây là giọng đọc Minh Quân Pro của mô hình VieNeu-TTS v3 Turbo.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:adam_bua",
    modelId: "vieneu:adam_bua",
    name: "Adam bựa (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Hài hước, tự nhiên (48 kHz)",
    gender: "male",
    description: "Phong cách trẻ trung, dí dỏm, độc đáo và lôi cuốn.",
    sampleText:
      "Chào anh em, hôm nay chúng ta cùng khám phá điều vô cùng thú vị nhé!",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:truc_ly",
    modelId: "vieneu:truc_ly",
    name: "Trúc Ly (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Tự nhiên, dịu dàng (48 kHz)",
    gender: "female",
    description: "Giọng nữ miền Bắc thanh thoát, tròn vành rõ chữ, truyền cảm.",
    sampleText:
      "Chào bạn, rất vui được gặp bạn trong chương trình ngày hôm nay.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:anh_khoi",
    modelId: "vieneu:anh_khoi",
    name: "Anh Khôi (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Kể chuyện (48 kHz)",
    gender: "male",
    description: "Giọng nam miền Bắc phong cách kể chuyện kịch tính, lôi cuốn.",
    sampleText:
      "Màn đêm buông xuống, khu rừng bắt đầu phát ra những âm thanh kỳ lạ.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:mai_anh",
    modelId: "vieneu:mai_anh",
    name: "Mai Anh (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Tin tức (48 kHz)",
    gender: "female",
    description:
      "Giọng nữ chuẩn phát thanh viên tin tức rành mạch, chuyên nghiệp.",
    sampleText:
      "Bản tin tổng hợp thời sự kinh tế và xã hội hôm nay xin kính chào quý khán giả.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Tin tức",
  },
  {
    id: "vieneu:thuy_dung",
    modelId: "vieneu:thuy_dung",
    name: "Thùy Dung (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Nam · Tin tức (48 kHz)",
    gender: "female",
    description:
      "Âm sắc miền Nam tự nhiên, nhã nhặn, giọng đọc tin tức chuẩn xác.",
    sampleText:
      "Kính chào quý thính giả đang theo dõi bản tin sáng trên làn sóng phát thanh.",
    recommended: true,
    engine: "vieneu",
    region: "Nam",
    style: "Tin tức",
  },
  {
    id: "vieneu:thien_tam_duc",
    modelId: "vieneu:thien_tam_duc",
    name: "Thiền Tâm Đức (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tâm sự, triết lý (48 kHz)",
    gender: "male",
    description:
      "Tông giọng trầm ấm, sâu lắng, mang năng lượng an tĩnh, thiền định.",
    sampleText:
      "Hít vào một hơi thật sâu, cảm nhận sự bình an đang lan tỏa khắp cơ thể.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:ngoc_huyen",
    modelId: "vieneu:ngoc_huyen",
    name: "Ngọc Huyền (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Tự nhiên, ngọt ngào (48 kHz)",
    gender: "female",
    description: "Giọng nữ trẻ miền Bắc ngọt ngào, trong sáng, thân thiện.",
    sampleText:
      "Chúc các bạn có một ngày mới ngập tràn niềm vui và năng lượng tích cực.",
    recommended: true,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:quang_son",
    modelId: "vieneu:quang_son",
    name: "Quang Sơn (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Trung · Tự nhiên (48 kHz)",
    gender: "male",
    description:
      "Âm sắc miền Trung mộc mạc, phóng khoáng, chân thật và gần gũi.",
    sampleText:
      "Xin chào bà con cô bác, hôm nay mình cùng về thăm vùng đất miền Trung nắng gió.",
    recommended: true,
    engine: "vieneu",
    region: "Trung",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:ngoc_tran",
    modelId: "vieneu:ngoc_tran",
    name: "Ngọc Trân (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Trung · Tự nhiên, duyên dáng (48 kHz)",
    gender: "female",
    description:
      "Giọng nữ miền Trung đằm thắm, mang nét duyên dáng, ngọt ngào.",
    sampleText: "Mời bạn ghé lại miền Trung nghe câu hò câu hát quê hương.",
    recommended: true,
    engine: "vieneu",
    region: "Trung",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:minh_duc",
    modelId: "vieneu:minh_duc",
    name: "Minh Đức (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tin tức (48 kHz)",
    gender: "male",
    description:
      "Giọng nam miền Bắc dõng dạc, nghiêm túc, phong thái phát thanh viên.",
    sampleText: "Bản tin thời sự hôm nay có những nội dung đáng chú ý sau đây.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Tin tức",
  },
  {
    id: "vieneu:pham_tuyen",
    modelId: "vieneu:pham_tuyen",
    name: "Phạm Tuyên (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tự nhiên (48 kHz)",
    gender: "male",
    description: "Giọng nam miền Bắc tự nhiên, gần gũi, đời thường.",
    sampleText:
      "Chào anh em, hôm nay thời tiết đẹp quá, chúng ta bắt đầu công việc thôi.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:thai_son",
    modelId: "vieneu:thai_son",
    name: "Thái Sơn (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Nam · Kể chuyện (48 kHz)",
    gender: "male",
    description:
      "Trầm ấm, hào sảng Nam Bộ, thích hợp đọc truyện dã sử hoặc phiêu lưu.",
    sampleText:
      "Vào những năm tháng ấy, khắp miền sông nước Cửu Long dấy lên phong trào hào kiệt.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:xuan_vinh",
    modelId: "vieneu:xuan_vinh",
    name: "Xuân Vĩnh (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tự nhiên (48 kHz)",
    gender: "male",
    description:
      "Nhanh nhẹn, biểu cảm linh hoạt, phong cách tự nhiên hiện đại.",
    sampleText:
      "Hãy cùng theo dõi để xem kết quả bất ngờ trong video ngày hôm nay.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:thanh_binh",
    modelId: "vieneu:thanh_binh",
    name: "Thanh Bình (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Kể chuyện (48 kHz)",
    gender: "male",
    description: "Sâu lắng, nhịp điệu thong thả, thích hợp tản văn và hồi ký.",
    sampleText:
      "Mỗi con phố của Hà Nội mùa này đều vương vấn mùi hoa sữa nồng nàn.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:ngoc_linh",
    modelId: "vieneu:ngoc_linh",
    name: "Ngọc Linh (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Kể chuyện (48 kHz)",
    gender: "female",
    description:
      "Hút hồn, diễn cảm tốt theo từng chuyển biến tâm trạng nhân vật.",
    sampleText:
      "Cô bước ra hiên nhà, ánh mắt dõi theo bóng người xa dần nơi ngõ nhỏ.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:doan_trang",
    modelId: "vieneu:doan_trang",
    name: "Đoan Trang (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Tự nhiên (48 kHz)",
    gender: "female",
    description: "Tươi tắn, tự nhiên, gần gũi, giọng đọc nhẹ nhàng duyên dáng.",
    sampleText:
      "Cảm ơn bạn đã luôn đồng hành cùng kênh trong suốt thời gian qua.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:thuc_doan",
    modelId: "vieneu:thuc_doan",
    name: "Thục Đoan (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Nam · Kể chuyện (48 kHz)",
    gender: "female",
    description:
      "Ngọt ngào miền Nam, truyền tải trọn vẹn sự tinh tế và cảm xúc.",
    sampleText: "Bến nước chiều hôm gió thổi lay nhẹ rặng dừa xanh soi bóng.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Kể chuyện",
  },
  {
    id: "vieneu:minh_triet",
    modelId: "vieneu:minh_triet",
    name: "Minh Triết (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Nam · Tin tức (48 kHz)",
    gender: "male",
    description:
      "Chững chạc, phát âm rõ ràng, chuẩn phong cách phóng sự tài liệu miền Nam.",
    sampleText: "Sau đây là các diễn biến mới nhất trên thị trường tài chính.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Tin tức",
  },
  {
    id: "vieneu:my_duyen",
    modelId: "vieneu:my_duyen",
    name: "Mỹ Duyên (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Nam · Đọc truyện (48 kHz)",
    gender: "female",
    description:
      "Êm đềm, ngọt lịm, rất thích hợp đọc tiểu thuyết, truyện ngôn tình.",
    sampleText:
      "Dù năm tháng trôi qua, những kỷ niệm thời thanh xuân vẫn nguyên vẹn.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Đọc truyện",
  },
  {
    id: "vieneu:quynh_anh",
    modelId: "vieneu:quynh_anh",
    name: "Quỳnh Anh (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Bắc · Đọc truyện (48 kHz)",
    gender: "female",
    description:
      "Sâu sắc, ấm áp, nhịp điệu ngắt nghỉ điêu luyện, phù hợp truyện audio.",
    sampleText:
      "Từng trang sách mở ra như dẫn dắt người đọc vào thế giới nhiệm màu.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Đọc truyện",
  },
  {
    id: "vieneu:duc_tri",
    modelId: "vieneu:duc_tri",
    name: "Đức Trí (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Nam · Đọc truyện (48 kHz)",
    gender: "male",
    description:
      "Giọng nam miền Nam lôi cuốn, có chiều sâu, thích hợp truyện trinh thám phiêu lưu.",
    sampleText:
      "Dấu vết để lại tại hiện trường khiến vụ án càng trở nên bí ẩn.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Đọc truyện",
  },
  {
    id: "vieneu:kim_thanh",
    modelId: "vieneu:kim_thanh",
    name: "Kim Thanh (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nữ · Miền Nam · Đọc truyện (48 kHz)",
    gender: "female",
    description:
      "Trong trẻo, thanh tú, tự nhiên, thích hợp đọc truyện tuổi học trò.",
    sampleText:
      "Tiếng trống tan trường rộn rã báo hiệu mùa hè rực nắng đã đến.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Đọc truyện",
  },
  {
    id: "vieneu:adam",
    modelId: "vieneu:adam",
    name: "Adam (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Nam · Tự nhiên (48 kHz)",
    gender: "male",
    description: "Hiện đại, tự nhiên, sinh động, mang phong cách trẻ trung.",
    sampleText:
      "Chào mừng các bạn đã quay trở lại với chuỗi video công nghệ của mình.",
    recommended: false,
    engine: "vieneu",
    region: "Nam",
    style: "Tự nhiên",
  },
  {
    id: "vieneu:manh_dung",
    modelId: "vieneu:manh_dung",
    name: "Mạnh Dũng (VieNeu Turbo)",
    tag: "VieNeu Turbo · Nam · Miền Bắc · Tự nhiên (48 kHz)",
    gender: "male",
    description:
      "Vững chãi, chân phương, mộc mạc, giọng đọc nam tính tự nhiên.",
    sampleText:
      "Cuộc sống luôn có những thử thách, nhưng lòng kiên định sẽ đưa ta tới đích.",
    recommended: false,
    engine: "vieneu",
    region: "Bắc",
    style: "Tự nhiên",
  },
];

export interface SupertonicVoiceMeta extends VoiceDefinition {
  voiceKey: string;
  sizeBytes: number;
}

export const SUPERTONIC_VOICES: SupertonicVoiceMeta[] = [
  {
    id: "supertonic:F1",
    modelId: "supertonic:F1",
    voiceKey: "F1",
    name: "F1 (Supertonic 3)",
    tag: "Supertonic 3 · Nữ · Đa ngôn ngữ (44.1 kHz)",
    gender: "female",
    description:
      "Giọng nữ Preset F1 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc F1 của mô hình Supertone Supertonic ba.",
    recommended: true,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 292046,
  },
  {
    id: "supertonic:F2",
    modelId: "supertonic:F2",
    voiceKey: "F2",
    name: "F2 (Supertonic 3)",
    tag: "Supertonic 3 · Nữ · Đa ngôn ngữ (44.1 kHz)",
    gender: "female",
    description:
      "Giọng nữ Preset F2 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc F2 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 292423,
  },
  {
    id: "supertonic:F3",
    modelId: "supertonic:F3",
    voiceKey: "F3",
    name: "F3 (Supertonic 3)",
    tag: "Supertonic 3 · Nữ · Đa ngôn ngữ (44.1 kHz)",
    gender: "female",
    description:
      "Giọng nữ Preset F3 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc F3 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 290794,
  },
  {
    id: "supertonic:F4",
    modelId: "supertonic:F4",
    voiceKey: "F4",
    name: "F4 (Supertonic 3)",
    tag: "Supertonic 3 · Nữ · Đa ngôn ngữ (44.1 kHz)",
    gender: "female",
    description:
      "Giọng nữ Preset F4 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc F4 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 291808,
  },
  {
    id: "supertonic:F5",
    modelId: "supertonic:F5",
    voiceKey: "F5",
    name: "F5 (Supertonic 3)",
    tag: "Supertonic 3 · Nữ · Đa ngôn ngữ (44.1 kHz)",
    gender: "female",
    description:
      "Giọng nữ Preset F5 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc F5 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 291479,
  },
  {
    id: "supertonic:M1",
    modelId: "supertonic:M1",
    voiceKey: "M1",
    name: "M1 (Supertonic 3)",
    tag: "Supertonic 3 · Nam · Đa ngôn ngữ (44.1 kHz)",
    gender: "male",
    description:
      "Giọng nam Preset M1 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc M1 của mô hình Supertone Supertonic ba.",
    recommended: true,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 291748,
  },
  {
    id: "supertonic:M2",
    modelId: "supertonic:M2",
    voiceKey: "M2",
    name: "M2 (Supertonic 3)",
    tag: "Supertonic 3 · Nam · Đa ngôn ngữ (44.1 kHz)",
    gender: "male",
    description:
      "Giọng nam Preset M2 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc M2 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 292055,
  },
  {
    id: "supertonic:M3",
    modelId: "supertonic:M3",
    voiceKey: "M3",
    name: "M3 (Supertonic 3)",
    tag: "Supertonic 3 · Nam · Đa ngôn ngữ (44.1 kHz)",
    gender: "male",
    description:
      "Giọng nam Preset M3 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc M3 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 290198,
  },
  {
    id: "supertonic:M4",
    modelId: "supertonic:M4",
    voiceKey: "M4",
    name: "M4 (Supertonic 3)",
    tag: "Supertonic 3 · Nam · Đa ngôn ngữ (44.1 kHz)",
    gender: "male",
    description:
      "Giọng nam Preset M4 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc M4 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 291522,
  },
  {
    id: "supertonic:M5",
    modelId: "supertonic:M5",
    voiceKey: "M5",
    name: "M5 (Supertonic 3)",
    tag: "Supertonic 3 · Nam · Đa ngôn ngữ (44.1 kHz)",
    gender: "male",
    description:
      "Giọng nam Preset M5 của Supertone Supertonic 3 (hỗ trợ 31 ngôn ngữ, có Tiếng Việt).",
    sampleText:
      "Xin chào, đây là giọng đọc M5 của mô hình Supertone Supertonic ba.",
    recommended: false,
    engine: "supertonic",
    style: "Đa ngôn ngữ",
    sizeBytes: 291469,
  },
];
