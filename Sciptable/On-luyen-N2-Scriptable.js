// Ôn luyện N2 trên Scriptable
// Chép file Ôn luyện N2.html vào thư mục Scriptable trong ứng dụng Tệp.
// Chạy script này. Nếu chưa có file HTML hợp lệ, chọn bản mới từ ứng dụng Tệp.
// Tiến độ dùng lại file lưu của phiên bản Scriptable trước trong bộ nhớ và iCloud.

const HTML_FILE = "Ôn luyện N2.html";
const MIN_HTML_VERSION = 6;
const PROGRESS_FILE = "Ôn luyện N2 - tiến độ.json";
const PREFERENCES_FILE = "Ôn luyện N2 - tùy chọn.json";
const TOPICS = ["kanji", "vocab", "grammar", "adverbs", "affixes"];
const PREFERENCE_RULES = {
  "n2w-mode": value => ["card", "list", "quiz"].includes(value),
  "n2w-type": value => TOPICS.includes(value),
  "n2w-units": value => isRecord(value) && Object.entries(value).every(([key, units]) =>
    TOPICS.includes(key) && Array.isArray(units) && units.every(unit => Number.isInteger(unit) && unit > 0)),
  "n2w-rev": value => typeof value === "boolean",
  "n2w-qdir": value => ["jv", "vj"].includes(value),
  "n2w-qkanji-dir": value => ["kh", "hk"].includes(value),
  "n2w-qcount": value => [10, 20, 50, 0].includes(value),
  "n2w-qkanji": value => ["all", "single", "compound"].includes(value),
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeProgress(value) {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter(id => typeof id === "string" && id.length > 0))];
}

function normalizePreferences(value) {
  if (!isRecord(value)) return null;
  const preferences = {};
  for (const [key, isValid] of Object.entries(PREFERENCE_RULES)) {
    if (isValid(value[key])) preferences[key] = value[key];
  }
  return preferences;
}

function storageLocations() {
  const locations = [{ manager: FileManager.local(), cloud: false }];
  try {
    const manager = FileManager.iCloud();
    if (manager.documentsDirectory()) locations.push({ manager, cloud: true });
  } catch (error) {
    // iCloud Drive có thể đang tắt trên thiết bị.
  }
  return locations;
}

async function readStored(locations, filename, normalize, fallback, downloadCloud) {
  let newest = null;
  for (const { manager, cloud } of locations) {
    try {
      const path = manager.joinPath(manager.documentsDirectory(), filename);
      if (!manager.fileExists(path)) continue;
      if (cloud && !manager.isFileDownloaded(path)) {
        if (!downloadCloud) continue;
        await manager.downloadFileFromiCloud(path);
      }
      const value = normalize(manager.readString(path));
      if (value === null) continue;
      const date = manager.modificationDate(path);
      const modified = date ? date.getTime() : 0;
      if (!newest || modified > newest.modified) newest = { value, modified };
    } catch (error) {
      // Thử bản lưu còn lại nếu file chưa đọc được.
    }
  }
  return newest ? newest.value : fallback;
}

function writeStored(locations, filename, content) {
  let written = false;
  for (const { manager } of locations) {
    try {
      const path = manager.joinPath(manager.documentsDirectory(), filename);
      manager.writeString(path, content);
      written = true;
    } catch (error) {
      // Vẫn giữ bản lưu ở vị trí còn lại nếu khả dụng.
    }
  }
  return written;
}

function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}


function htmlVersion(html) {
  if (typeof html !== "string" || !/<\/head\s*>/i.test(html)) return 0;
  const match = html.match(/<meta\b[^>]*\bname=["']n2-version["']\s+content=["'](\d+)["'][^>]*>/i);
  return match ? Number(match[1]) : 0;
}

async function chooseHtml(locations) {
  let selection;
  try {
    selection = typeof DocumentPicker.openFile === "function"
      ? await DocumentPicker.openFile()
      : await DocumentPicker.open(["public.html"]);
  } catch (error) {
    return null; // Người dùng đóng trình chọn tệp.
  }
  const path = Array.isArray(selection) ? selection[0] : selection;
  if (!path || typeof path !== "string") return null;

  let html = null;
  for (const { manager, cloud } of locations) {
    try {
      if (cloud && manager.fileExists(path) && !manager.isFileDownloaded(path)) {
        await manager.downloadFileFromiCloud(path);
      }
      html = manager.readString(path);
      if (html) break;
    } catch (error) {
      // Tệp được chọn có thể nằm ngoài thư mục Scriptable.
    }
  }
  if (htmlVersion(html) < MIN_HTML_VERSION) {
    throw new Error("Hãy chọn file Ôn luyện N2.html bản mới có đủ 5 phần học (phiên bản 6 trở lên).");
  }
  if (!writeStored(locations, HTML_FILE, html)) {
    throw new Error("Không lưu được file Ôn luyện N2.html vào thư mục Scriptable.");
  }
  return html;
}

function injectState(html, state) {
  return html.replace(/<\/head\s*>/i, closing => (
    "<script>window.N2_SCRIPTABLE_STATE = " + scriptJson(state) + ";</script>\n" + closing
  ));
}

async function openStudy(locations, html, initial) {
  const view = new WebView();
  let savedKnown = JSON.stringify(initial.known);
  let savedPreferences = JSON.stringify(initial.preferences);
  let pendingSave = false;
  let wantUpdate = false;

  function saveSnapshot(json) {
    if (typeof json !== "string") return;
    const state = JSON.parse(json);
    if (!isRecord(state)) return;
    const known = normalizeProgress(state.known);
    const preferences = normalizePreferences(state.preferences);
    if (known === null || preferences === null) return;
    const knownJson = JSON.stringify(known);
    const preferencesJson = JSON.stringify(preferences);
    if (knownJson !== savedKnown && writeStored(locations, PROGRESS_FILE, knownJson)) savedKnown = knownJson;
    if (preferencesJson !== savedPreferences && writeStored(locations, PREFERENCES_FILE, preferencesJson)) {
      savedPreferences = preferencesJson;
    }
    pendingSave = savedKnown !== knownJson || savedPreferences !== preferencesJson;
  }

  view.shouldAllowRequest = request => {
    const url = String(request.url || "");
    if (!url.startsWith("n2app:")) return true;
    if (/^n2app:\/\/update\/?$/.test(url)) {
      wantUpdate = true;
      return false;
    }
    const change = url.match(/^n2app:\/\/save\/?\?d=([^#]*)$/);
    if (change) {
      try {
        saveSnapshot(decodeURIComponent(change[1]));
      } catch (error) {
        // Bỏ qua dữ liệu sai định dạng do WebView gửi tới.
      }
    }
    return false;
  };

  await view.loadHTML(injectState(html, initial));
  await view.present(true);
  try {
    // Lưu lần cuối nếu người dùng đóng ngay sau khi đánh dấu thẻ.
    const finalSnapshot = await view.evaluateJavaScript("window.n2ScriptableSnapshot()", false);
    saveSnapshot(finalSnapshot);
  } catch (error) {
    // Nếu WebView đã đóng hoàn toàn, lượt lưu trước vẫn ở trong bộ nhớ.
  }
  if (pendingSave) throw new Error("Không lưu được tiến độ hoặc tùy chọn. Hãy kiểm tra bộ nhớ máy và iCloud.");
  return wantUpdate;
}

function makeWidget(known) {
  const widget = new ListWidget();
  widget.backgroundColor = new Color("#f9f6ee");
  widget.url = URLScheme.forRunningScript();

  const subtitle = widget.addText("にほんご・N2");
  subtitle.font = Font.mediumSystemFont(12);
  subtitle.textColor = new Color("#b0823a");
  widget.addSpacer(4);

  const title = widget.addText("Ôn luyện N2");
  title.font = Font.boldSystemFont(20);
  title.textColor = new Color("#1f2433");
  widget.addSpacer(6);

  const progress = widget.addText("Đã thuộc: " + known.length + " mục");
  progress.font = Font.mediumSystemFont(13);
  progress.textColor = new Color("#4f7a4a");
  widget.addSpacer(4);

  const hint = widget.addText("Hán tự · Từ vựng · Ngữ pháp\nPhó từ · Tiền tố / Hậu tố");
  hint.font = Font.systemFont(11);
  hint.textColor = new Color("#7b776d");
  Script.setWidget(widget);
}

async function main() {
  const locations = storageLocations();
  const getKnown = () => readStored(locations, PROGRESS_FILE,
    text => normalizeProgress(JSON.parse(text)), [], !config.runsInWidget);
  if (config.runsInWidget) {
    makeWidget(await getKnown());
    return;
  }
  const getPreferences = () => readStored(locations, PREFERENCES_FILE,
    text => normalizePreferences(JSON.parse(text)), {}, true);
  let html = await readStored(locations, HTML_FILE,
    text => htmlVersion(text) >= MIN_HTML_VERSION ? text : null, null, true);
  if (!html) html = await chooseHtml(locations);

  while (html) {
    const [known, preferences] = await Promise.all([getKnown(), getPreferences()]);
    const wantUpdate = await openStudy(locations, html, { known, preferences });
    if (!wantUpdate) return;
    html = await chooseHtml(locations);
  }
}

async function run() {
  try {
    await main();
  } catch (error) {
    if (config.runsInWidget) {
      console.error(String(error));
      return;
    }
    const alert = new Alert();
    alert.title = "Ôn luyện N2";
    alert.message = String(error && error.message ? error.message : error);
    alert.addAction("OK");
    await alert.present();
  } finally {
    Script.complete();
  }
}

await run();
