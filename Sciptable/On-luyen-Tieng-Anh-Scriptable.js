// =====================================================================
// Ôn luyện Tiếng Anh 3000 — Ứng dụng ôn tập 3.000 từ vựng Oxford thông dụng trên Scriptable iOS
// =====================================================================
// Hướng dẫn cài đặt trên iPhone / iPad:
// 1. Mở ứng dụng Scriptable trên iPhone, tạo script mới và dán toàn bộ mã nguồn này vào.
// 2. Chép file "Ôn luyện Tiếng Anh 3000.html" (hoặc "On luyen Tieng Anh 3000.html") vào thư mục
//    "Scriptable" trong ứng dụng Tệp (Files).
//    (Hoặc khi mở script lần đầu, chọn "Chọn file HTML" và chọn file "Ôn luyện Tiếng Anh 3000.html").
// 3. Tiến độ học (danh sách từ đã thuộc) sẽ được tự động lưu vào bộ nhớ máy và đồng bộ iCloud.
// 4. Có thể thêm tiện ích (Widget) ra màn hình chính để theo dõi tiến độ mỗi ngày.
// =====================================================================

const FILE_NAMES = [
  "Ôn luyện Tiếng Anh 3000.html",
  "On luyen Tieng Anh 3000.html",
  "Ôn luyện Tiếng Anh.html",
  "On luyen Tieng Anh.html"
];
const DEFAULT_FILE_NAME = "Ôn luyện Tiếng Anh 3000.html";
const STATE_NAME = "Ôn luyện Tiếng Anh 3000 - tiến độ.json";
const MIN_VERSION = 1; // Phiên bản HTML tối thiểu yêu cầu
const TOTAL_WORDS = 3396;

// ----------------------------------------------------
// Quản lý hệ thống tệp (Hỗ trợ cả iCloud Drive và Bộ nhớ máy)
// ----------------------------------------------------
function getLocalFM() {
  return FileManager.local();
}

function getICloudFM() {
  try {
    const fc = FileManager.iCloud();
    if (fc && fc.documentsDirectory()) return fc;
  } catch (e) {}
  return null;
}

// Lấy danh sách các vị trí lưu trữ hợp lệ
function getStorageEntries(fileName) {
  const entries = [];
  const fc = getICloudFM();
  if (fc) {
    entries.push({ fm: fc, path: fc.joinPath(fc.documentsDirectory(), fileName), isCloud: true });
  }
  const fl = getLocalFM();
  if (fl) {
    entries.push({ fm: fl, path: fl.joinPath(fl.documentsDirectory(), fileName), isCloud: false });
  }
  return entries;
}

// Đọc an toàn từ bất kỳ đường dẫn nào (hỗ trợ cả iCloud Drive và Local DocumentPicker)
async function readAnyPath(filePath) {
  if (!filePath || typeof filePath !== "string") return null;

  // 1. Thử đọc bằng iCloud FileManager
  const fc = getICloudFM();
  if (fc) {
    try {
      if (fc.fileExists(filePath)) {
        if (!fc.isFileDownloaded(filePath)) {
          await fc.downloadFileFromiCloud(filePath);
        }
        const text = fc.readString(filePath);
        if (text && text.trim().length > 0) return text;
      }
    } catch (e) {}
  }

  // 2. Thử đọc bằng Local FileManager
  const fl = getLocalFM();
  if (fl) {
    try {
      if (fl.fileExists(filePath)) {
        const text = fl.readString(filePath);
        if (text && text.trim().length > 0) return text;
      }
    } catch (e) {}
  }

  // 3. Fallback đọc trực tiếp
  try {
    const text = fl.readString(filePath);
    if (text && text.trim().length > 0) return text;
  } catch (e) {}
  if (fc) {
    try {
      const text = fc.readString(filePath);
      if (text && text.trim().length > 0) return text;
    } catch (e) {}
  }

  return null;
}

// ----------------------------------------------------
// Kiểm tra phiên bản HTML
// ----------------------------------------------------
function htmlVersion(html) {
  const m = String(html || "").match(/name="(?:en|n2)-version" content="(\d+)"/);
  return m ? parseInt(m[1], 10) : 0;
}

// ----------------------------------------------------
// Đọc và lưu tiến độ học tập (JSON)
// ----------------------------------------------------
function readState() {
  const entries = getStorageEntries(STATE_NAME);
  for (const { fm, path } of entries) {
    try {
      if (fm.fileExists(path)) {
        const text = fm.readString(path);
        if (text) {
          const data = JSON.parse(text);
          if (Array.isArray(data)) return data;
        }
      }
    } catch (e) {}
  }
  return [];
}

function writeState(list) {
  if (!Array.isArray(list)) return;
  const json = JSON.stringify(list);
  const entries = getStorageEntries(STATE_NAME);
  for (const { fm, path } of entries) {
    try {
      fm.writeString(path, json);
    } catch (e) {}
  }
}

// ----------------------------------------------------
// Tìm và lưu file HTML
// ----------------------------------------------------
async function findStoredHtml() {
  for (const fName of FILE_NAMES) {
    const entries = getStorageEntries(fName);
    for (const { fm, path, isCloud } of entries) {
      try {
        if (fm.fileExists(path)) {
          if (isCloud && !fm.isFileDownloaded(path)) {
            try { await fm.downloadFileFromiCloud(path); } catch (e) {}
          }
          const html = fm.readString(path);
          if (html && htmlVersion(html) >= MIN_VERSION) {
            saveHtmlToStorage(html); // Đảm bảo đồng bộ cả local và iCloud
            return html;
          }
        }
      } catch (e) {}
    }
  }
  return null;
}

function saveHtmlToStorage(html) {
  const entries = getStorageEntries(DEFAULT_FILE_NAME);
  for (const { fm, path } of entries) {
    try {
      fm.writeString(path, html);
    } catch (e) {}
  }
}

// ----------------------------------------------------
// Chọn file HTML qua DocumentPicker (khi chưa có hoặc muốn cập nhật)
// ----------------------------------------------------
async function pickHtml(firstTime) {
  const a = new Alert();
  a.title = firstTime ? "Chọn file Ôn luyện Tiếng Anh" : "Cập nhật file Ôn luyện Tiếng Anh";
  a.message = firstTime
    ? "Vui lòng chọn file 'Ôn luyện Tiếng Anh 3000.html' (trong ứng dụng Tệp/Files hoặc thư mục Tải về). Script sẽ tự động lưu lại cho các lần sau."
    : "Chọn file HTML mới. Tiến độ học của bạn sẽ được giữ nguyên.";
  a.addAction("Chọn file HTML");
  a.addCancelAction("Huỷ");

  const res = await a.present();
  if (res === -1) return null;

  let picked = null;
  try {
    if (typeof DocumentPicker.openFile === "function") {
      picked = await DocumentPicker.openFile();
    } else {
      picked = await DocumentPicker.open(["public.item", "public.html", "public.plain-text"]);
    }
  } catch (e) {
    return null; // Người dùng đóng/huỷ picker
  }

  if (!picked) return null;
  const pickedPath = Array.isArray(picked) ? picked[0] : picked;
  if (!pickedPath || typeof pickedPath !== "string") return null;

  const html = await readAnyPath(pickedPath);
  if (!html) {
    throw new Error("Không đọc được file vừa chọn. Hãy đảm bảo file đã được tải về trong ứng dụng Tệp (Files).");
  }

  const ver = htmlVersion(html);
  if (ver < MIN_VERSION) {
    const w = new Alert();
    w.title = "Phiên bản file cũ";
    w.message = `File vừa chọn là bản cũ (v${ver}). Vui lòng chọn file 'Ôn luyện Tiếng Anh 3000.html' mới nhất (từ v${MIN_VERSION} trở lên).`;
    w.addAction("OK");
    await w.present();
    return null;
  }

  saveHtmlToStorage(html);
  return html;
}

// ----------------------------------------------------
// Mở giao diện học tập (WebView)
// ----------------------------------------------------
async function openStudy(rawHtml) {
  let wantUpdate = false;
  const wv = new WebView();

  // Bắt các sự kiện gửi từ giao diện web (hỗ trợ cả enapp:// và n2app://)
  wv.shouldAllowRequest = (req) => {
    try {
      const url = String(req.url || "");
      const isEnApp = url.indexOf("enapp://") === 0;
      const isN2App = url.indexOf("n2app://") === 0;
      if (!isEnApp && !isN2App) return true;

      if (url.includes("save")) {
        const i = url.indexOf("d=");
        if (i >= 0) {
          const rawData = decodeURIComponent(url.slice(i + 2));
          writeState(JSON.parse(rawData));
        }
      } else if (url.includes("update")) {
        wantUpdate = true;
      }
      return false;
    } catch (e) {
      return false;
    }
  };

  // Nạp tiến độ học hiện tại
  const savedState = readState();
  const savedJson = JSON.stringify(savedState);

  // Script cầu nối (Bridge) tự động gọi window.enNative() & window.n2Native() ngay khi trang sẵn sàng
  const bridgeScript = `
<script>
(function() {
  var saved = ${savedJson};
  function applyNative() {
    var ok = false;
    if (typeof window.enNative === 'function') {
      window.enNative(saved);
      ok = true;
    }
    if (typeof window.n2Native === 'function') {
      window.n2Native(saved);
      ok = true;
    }
    return ok;
  }
  if (!applyNative()) {
    document.addEventListener('DOMContentLoaded', applyNative);
    window.addEventListener('load', applyNative);
    var count = 0;
    var timer = setInterval(function() {
      count++;
      if (applyNative() || count > 20) clearInterval(timer);
    }, 50);
  }
})();
</script>
</body>`;

  let processedHtml = rawHtml;
  if (processedHtml.includes("</body>")) {
    processedHtml = processedHtml.replace("</body>", bridgeScript);
  } else {
    processedHtml += bridgeScript;
  }

  // Tải trực tiếp nội dung HTML
  await wv.loadHTML(processedHtml);

  // Fallback evaluateJavaScript thêm một lần nữa
  try {
    await wv.evaluateJavaScript(`if (window.enNative) { window.enNative(${savedJson}); } else if (window.n2Native) { window.n2Native(${savedJson}); } 1;`);
  } catch (e) {}

  // Hiển thị toàn màn hình
  await wv.present(true);
  return wantUpdate;
}

// ----------------------------------------------------
// Tiện ích màn hình chính (Widget)
// ----------------------------------------------------
function makeWidget() {
  const w = new ListWidget();
  const isDark = Device.isUsingDarkAppearance();
  w.backgroundColor = isDark ? new Color("#1b1a17") : new Color("#f9f6ee");
  w.url = URLScheme.forRunningScript();

  const sub = w.addText("Oxford 3000™");
  sub.font = Font.semiboldSystemFont(11);
  sub.textColor = new Color("#b0823a");
  w.addSpacer(3);

  const title = w.addText("Ôn luyện Tiếng Anh");
  title.font = Font.boldSystemFont(18);
  title.textColor = isDark ? new Color("#efe9dc") : new Color("#1c2436");
  w.addSpacer(6);

  const knownList = readState();
  const count = knownList.length;
  const pct = Math.round((count / TOTAL_WORDS) * 100);

  if (count > 0) {
    const stat = w.addText(`Đã thuộc: ${count}/${TOTAL_WORDS} từ (${pct}%)`);
    stat.font = Font.mediumSystemFont(13);
    stat.textColor = new Color("#4f7a4a");
    w.addSpacer(4);
  } else {
    const stat = w.addText(`34 ngày · 100 từ/ngày`);
    stat.font = Font.mediumSystemFont(13);
    stat.textColor = isDark ? new Color("#958e80") : new Color("#4d4f58");
    w.addSpacer(4);
  }

  const hint = w.addText("Lộ trình 100 từ mỗi ngày\nChạm để mở thẻ học →");
  hint.font = Font.systemFont(12);
  hint.textColor = isDark ? new Color("#958e80") : new Color("#7b776d");

  Script.setWidget(w);
}

// ----------------------------------------------------
// Hiển thị thông báo lỗi
// ----------------------------------------------------
async function showError(step, e) {
  const a = new Alert();
  a.title = "Lỗi ở bước: " + step;
  a.message = String(e && e.message ? e.message : e);
  a.addAction("OK");
  await a.present();
}

// ----------------------------------------------------
// Hàm thực thi chính
// ----------------------------------------------------
async function main() {
  if (config.runsInWidget) {
    makeWidget();
    return;
  }

  let html = null;
  try {
    html = await findStoredHtml();
  } catch (e) {
    await showError("Tìm file HTML đã lưu", e);
  }

  if (!html) {
    try {
      html = await pickHtml(true);
    } catch (e) {
      await showError("Chọn file HTML", e);
      return;
    }
    if (!html) return;
  }

  while (true) {
    let wantUpdate = false;
    try {
      wantUpdate = await openStudy(html);
    } catch (e) {
      await showError("Mở trang học", e);
      return;
    }

    if (!wantUpdate) break;

    try {
      const newHtml = await pickHtml(false);
      if (newHtml) {
        html = newHtml;
      }
    } catch (e) {
      await showError("Cập nhật file", e);
    }
  }
}

await main();
Script.complete();
