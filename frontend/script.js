/* =========================================================================
   1. SUPABASE CONFIG, STATE & SHARED HELPERS
   ========================================================================= */
const SUPABASE_URL = "https://rdtxlfzemxawfvhsdyci.supabase.co";
const SUPABASE_KEY = "sb_publishable_EMOXW7jUISsGYXLl_eROMw_giJBKpIv";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

let currentUser = null;
let currentCourse = null;
let currentChat = null;
let menuChat = null;
let chats = [];
let courses = [];
let selectedImages = [];
let chatSearchQuery = "";
let authMode = "login";
let recovering = location.hash.includes("type=recovery");

const $ = id => document.getElementById(id);
const landing = $("landing");
const coursesPage = $("coursesPage");
const modal = $("modal");
const modalCard = $("modalCard");
const app = document.querySelector(".app");
const sidebar = $("sidebar");
const menuToggle = document.querySelector(".menu-btn");
const chatMessages = $("chatMessages");
const question = $("question");
const sendButton = $("sendButton");
const attachButton = $("attachButton");
const attachMenu = $("attachMenu");
const fileInput = $("fileInput");
const filePreview = $("filePreview");
const headAvatarBtn = $("headAvatarBtn");
const headUserMenu = $("headUserMenu");
const chatContextMenu = $("chatContextMenu");
const accountDropdown = $("accountDropdown");
const railGearMenu = $("railGearMenu");
const authOverlay = $("authOverlay");

function showDbError(action, error) {
  console.error(action, error);
  alert(`Lỗi database: ${action}\n${error.message || error}`);
}

function setAvatar(el, url) {
  if (!el) return;
  el.innerHTML = url ? "" : '<i class="fa-solid fa-circle-user"></i>';
  if (url) {
    const img = document.createElement("img");
    img.src = url;
    img.className = "avatar-img";
    el.appendChild(img);
  }
}

function renderTex(el, tex) {
  if (!el) return;
  if (typeof katex !== "undefined") {
    katex.render(tex, el, { displayMode: false, throwOnError: false });
  } else {
    el.textContent = tex;
  }
}

function syncCanvasSize(cv, ctx) {
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (!w || !h) return false;
  const dpr = devicePixelRatio || 1;
  const key = `${w}x${h}@${dpr}`;
  if (cv.dataset.size !== key) {
    cv.width = w * dpr;
    cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cv.dataset.size = key;
  }
  return true;
}

function inCurrentCourse(chat) {
  return currentCourse ? chat.courseId === currentCourse.id : chat.courseId === null;
}

function clearChatView() {
  chatMessages.innerHTML = "";
  question.value = "";
  selectedImages = [];
  renderImagePreview();
}

async function signOutUser() {
  const { error } = await db.auth.signOut();
  if (error) showDbError("Không đăng xuất được", error);
}

/* =========================================================================
   2. THEME TOGGLE & TAB VISIBILITY
   ========================================================================= */
function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  localStorage.setItem("theme", isDark ? "dark" : "light");

  const label = isDark ? "Turn on the light" : "Turn off the light";
  document.querySelectorAll("[data-theme-toggle]").forEach(btn => {
    btn.setAttribute("aria-label", label);
    btn.title = label;
    btn.innerHTML = `<i class="${isDark ? "fa-regular" : "fa-solid"} fa-lightbulb"></i>`;
  });
}

applyTheme(localStorage.getItem("theme") || "light");

document.querySelectorAll("[data-theme-toggle]").forEach(btn => {
  btn.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
});

document.addEventListener("visibilitychange", () => {
  document.documentElement.toggleAttribute("data-tab-hidden", document.hidden);
});

/* =========================================================================
   3. MATH FILE & IMAGE ATTACHMENTS
   ========================================================================= */
const IMAGE_FILE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "heic"]);
const MATH_FILE_EXTS = new Set([
  ...IMAGE_FILE_EXTS,
  "pdf", "doc", "docx", "tex", "latex", "csv", "tsv", "xls", "xlsx", "txt", "md"
]);

const BADGE_TYPES = {
  pdf:   { cls: "pdf",  html: '<i class="fa-solid fa-file-pdf"></i>' },
  tex:   { cls: "tex",  html: "<span>&Sigma;</span>" },
  latex: { cls: "tex",  html: "<span>&Sigma;</span>" },
  doc:   { cls: "doc",  html: '<i class="fa-solid fa-file-word"></i>' },
  docx:  { cls: "doc",  html: '<i class="fa-solid fa-file-word"></i>' }
};

function getFileExt(nameOrUrl) {
  const clean = (nameOrUrl || "").split("#")[0].split("?")[0];
  const parts = clean.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

function isAllowedMathFile(file) {
  return Boolean((file.type && file.type.startsWith("image/")) || MATH_FILE_EXTS.has(getFileExt(file.name)));
}

function isImageAttachment(item) {
  if (typeof item === "string") return IMAGE_FILE_EXTS.has(getFileExt(item));
  return Boolean((item.type && item.type.startsWith("image/")) || IMAGE_FILE_EXTS.has(getFileExt(item.name)));
}

function getAttachmentName(url) {
  const match = (url || "").match(/#name=([^&]+)/);
  if (match) {
    try { return decodeURIComponent(match[1]); } catch {}
  }
  return (url || "").split("#")[0].split("/").pop() || "file";
}

function getMathBadgeInfo(ext) {
  if (BADGE_TYPES[ext]) return BADGE_TYPES[ext];
  if (["csv", "tsv", "xls", "xlsx"].includes(ext)) {
    return { cls: "data", html: '<i class="fa-solid fa-table"></i>' };
  }
  return { cls: "txt", html: '<i class="fa-solid fa-file-lines"></i>' };
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadImage(file) {
  const ext = getFileExt(file.name).replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${currentUser.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await db.storage
    .from("chat-images")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });

  if (error) {
    console.error("Upload tệp lỗi:", error);
    return null;
  }
  const { data } = db.storage.from("chat-images").getPublicUrl(path);
  return `${data.publicUrl}#name=${encodeURIComponent(file.name)}`;
}

function renderImagePreview() {
  filePreview.innerHTML = "";
  selectedImages.forEach((file, index) => {
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-image";
    removeBtn.innerHTML = "&times;";
    removeBtn.addEventListener("click", () => {
      selectedImages.splice(index, 1);
      renderImagePreview();
    });

    if (isImageAttachment(file)) {
      readImage(file).then(src => {
        const item = document.createElement("div");
        item.className = "preview-item";
        const img = document.createElement("img");
        img.src = src;
        item.append(img, removeBtn);
        filePreview.appendChild(item);
      });
    } else {
      const ext = getFileExt(file.name);
      const badge = getMathBadgeInfo(ext);
      const item = document.createElement("div");
      item.className = "preview-file-item";
      item.innerHTML = `
        <span class="math-file-badge ${badge.cls}">${badge.html}</span>
        <div class="preview-file-meta">
          <strong class="preview-file-name"></strong>
          <span>${ext.toUpperCase()}</span>
        </div>
      `;
      item.querySelector(".preview-file-name").textContent = file.name;
      item.appendChild(removeBtn);
      filePreview.appendChild(item);
    }
  });
}

async function appendAttachmentsToChat(items) {
  const container = document.createElement("div");
  container.className = "user-images";

  for (const item of items) {
    if (isImageAttachment(item)) {
      const img = document.createElement("img");
      img.src = typeof item === "string" ? item : await readImage(item);
      container.appendChild(img);
    } else {
      const isUrl = typeof item === "string";
      const name = isUrl ? getAttachmentName(item) : item.name;
      const badge = getMathBadgeInfo(getFileExt(name));
      const card = document.createElement(isUrl ? "a" : "div");
      card.className = "math-file-card";
      if (isUrl) Object.assign(card, { href: item, target: "_blank", rel: "noopener noreferrer" });
      card.innerHTML = `
        <span class="math-file-badge ${badge.cls}">${badge.html}</span>
        <span class="math-file-name"></span>
      `;
      card.querySelector(".math-file-name").textContent = name;
      container.appendChild(card);
    }
  }
  chatMessages.appendChild(container);
}

attachButton.addEventListener("click", () => attachMenu.classList.toggle("show"));
$("imageOption").addEventListener("click", () => {
  fileInput.click();
  attachMenu.classList.remove("show");
});

fileInput.addEventListener("change", () => {
  let rejected = false;
  Array.from(fileInput.files).forEach(file => {
    if (isAllowedMathFile(file)) selectedImages.push(file);
    else rejected = true;
  });
  if (rejected) {
    alert("Only math-solving files are supported: Images, PDF, Word (.doc/.docx), LaTeX (.tex), CSV/Excel, and TXT/MD.");
  }
  renderImagePreview();
  fileInput.value = "";
});

/* =========================================================================
   4. CHAT MESSAGES, HISTORY & CONTEXT MENU (⋮)
   ========================================================================= */
function getPinnedIds() {
  if (!currentUser) return [];
  try { return JSON.parse(localStorage.getItem("pinned_chats_" + currentUser.id) || "[]"); }
  catch { return []; }
}

function togglePinChat(chatId) {
  if (!currentUser) return;
  const pinned = getPinnedIds();
  const idx = pinned.indexOf(chatId);
  if (idx >= 0) pinned.splice(idx, 1);
  else pinned.unshift(chatId);
  localStorage.setItem("pinned_chats_" + currentUser.id, JSON.stringify(pinned));
  renderChatHistory();
}

function closeChatPopovers() {
  chatContextMenu.classList.remove("show");
  document.querySelectorAll(".chat-more-btn.open").forEach(b => b.classList.remove("open"));
}

function showAIMessage(text) {
  const el = document.createElement("div");
  el.className = "ai-message";
  chatMessages.appendChild(el);
  setAIText(el, text);
  return el;
}

// Math is detected first so Markdown rules never touch the LaTeX inside it
const MATH_PATTERN = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\$)(?:\\.|[^$\\\n])+?\$/g;

// Small, safe Markdown renderer: **bold**, *italic*, `code`, # headings, - bullets.
// All text is HTML-escaped first, so the reply can never inject HTML.
function renderMarkdown(text) {
  const stash = [];
  const keep = html => { stash.push(html); return "\u0000" + (stash.length - 1) + "\u0000"; };
  const escapeHtml = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  let out = String(text);

  // 1. Protect code and math from the formatting rules below
  out = out.replace(/```[^\n]*\n?([\s\S]*?)```/g,
    (_, code) => keep('<code class="md-block">' + escapeHtml(code.replace(/\n$/, "")) + "</code>"));
  out = out.replace(/`([^`\n]+)`/g, (_, code) => keep("<code>" + escapeHtml(code) + "</code>"));
  out = out.replace(MATH_PATTERN, match => keep(escapeHtml(match)));

  // 2. Escape the rest, then apply the formatting
  out = escapeHtml(out);
  // Gemini sometimes writes simple HTML tags instead of Markdown: allow only these, with no attributes
  out = out.replace(/&lt;(\/?)(strong|b|em|i|u|sub|sup)&gt;/gi, "<$1$2>").replace(/&lt;br\s*\/?&gt;/gi, "<br>");
  out = out.replace(/^([ \t]*)#{1,6}[ \t]+(.+)$/gm, "$1<strong>$2</strong>");
  out = out.replace(/^([ \t]*)[-*+][ \t]+/gm, "$1\u2022 ");
  out = out.replace(/\*\*(?=\S)([^\n]*?\S)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/g, "$1<em>$2</em>");

  // 3. Put the protected parts back
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[i]);
}

// Write text into an AI bubble and typeset its formulas with KaTeX
function setAIText(el, text) {
  el.innerHTML = renderMarkdown(text);

  if (typeof renderMathInElement === "function") {
    renderMathInElement(el, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
        { left: "$", right: "$", display: false }
      ],
      throwOnError: false
    });
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function saveAIMessage(text, chat = currentChat) {
  if (!chat) return;
  chat.messages.push({ role: "ai", text, images: [] });
  const { error } = await db.from("messages").insert({ chat_id: chat.id, role: "ai", text });
  if (error) showDbError("Không lưu được câu trả lời của AI", error);
}

function appendUserBubble(text) {
  const bubble = document.createElement("div");
  bubble.className = "user-message";
  bubble.textContent = text;
  chatMessages.appendChild(bubble);
}

/* ---------- AI + OCR ---------- */

const API_URL = "http://127.0.0.1:5000/api/chat";
const OCR_URL = "http://127.0.0.1:5000/api/ocr";

// true  = after OCR, show the LaTeX in an editable box and wait for "Solve"
// false = send the OCR result straight to Gemini
const REVIEW_OCR = true;

// Saved AI messages that start with this text hold the OCR result of an image
const OCR_PREFIX = "Recognized from image:";

// Send each image (data URL) to UniMERNet through the Flask backend -> LaTeX strings
async function recognizeImages(dataUrls) {
  const results = [];

  for (const image of dataUrls) {
    const response = await fetch(OCR_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
      signal: AbortSignal.timeout(180000)   // the first image loads the model
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "OCR failed");

    results.push(data.latex);
  }

  return results;
}

// The bubble that shows (and stores) the recognized formulas
function ocrBubbleText(latexList) {
  return OCR_PREFIX + "\n" + latexList
    .map((latex, i) => (latexList.length > 1 ? "Image " + (i + 1) + ": " : "") + "$$" + latex + "$$")
    .join("\n");
}

// Turn the saved chat into the history Gemini receives.
// An OCR bubble is merged into the user message that came just before it.
function buildHistory(chat) {
  const history = [];

  for (const m of chat.messages) {
    if (m.role === "ai" && m.text && m.text.startsWith(OCR_PREFIX)) {
      const formulas = m.text.slice(OCR_PREFIX.length).trim();
      const previous = history[history.length - 1];

      if (previous && previous.role === "user") {
        previous.text += "\n\nAttached image, read by OCR (may contain small errors):\n" + formulas;
      } else {
        history.push({
          role: "user",
          text: "Solve the following. It was read from an image by OCR and may contain small errors:\n" + formulas
        });
      }
      continue;
    }

    if (!m.text) continue;
    history.push({ role: m.role === "user" ? "user" : "model", text: m.text });
  }

  return history;
}

// Ask Gemini (through Flask) about the chat so far, then show and save the answer
async function askGemini(chat) {
  const aiElement = currentChat === chat ? showAIMessage("Thinking...") : null;
  sendButton.disabled = true;

  let answer = null;

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ history: buildHistory(chat) }),
      signal: AbortSignal.timeout(180000)
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed");

    answer = data.answer;
  } catch (error) {
    if (aiElement) setAIText(aiElement, "Error: " + error.message);
  } finally {
    sendButton.disabled = false;
  }

  if (answer === null) return;

  if (aiElement && aiElement.isConnected) {
    setAIText(aiElement, answer);
  } else if (currentChat === chat) {
    showAIMessage(answer);          // the user left and came back while waiting
  }

  await saveAIMessage(answer, chat);
}

// Editable box: check / fix the recognized LaTeX before Gemini sees it
function showOCRReview(chat, latexList) {
  const card = document.createElement("div");
  card.classList.add("ai-message", "ocr-review");

  const title = document.createElement("div");
  title.classList.add("ocr-review-title");
  title.textContent = "Recognized from image. Check it and fix any mistakes:";
  card.appendChild(title);

  const fields = [];

  const solveButton = document.createElement("button");
  solveButton.type = "button";
  solveButton.classList.add("ocr-solve");
  solveButton.textContent = "Solve";

  latexList.forEach(latex => {
    const preview = document.createElement("div");
    preview.classList.add("ocr-preview");

    const input = document.createElement("textarea");
    input.classList.add("ocr-input");
    input.value = latex;
    input.rows = 3;
    input.spellcheck = false;

    const renderPreview = () => {
      if (typeof katex === "undefined") { preview.textContent = input.value; return; }
      try {
        katex.render(input.value, preview, { displayMode: true, throwOnError: false });
      } catch (error) {
        preview.textContent = input.value;
      }
    };

    input.addEventListener("input", renderPreview);
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        solveButton.click();
      }
    });

    renderPreview();
    card.appendChild(preview);
    card.appendChild(input);
    fields.push(input);
  });

  solveButton.addEventListener("click", async () => {
    solveButton.disabled = true;

    const finalLatex = fields.map(field => field.value.trim()).filter(Boolean);

    if (finalLatex.length === 0) {
      card.remove();
      return;
    }

    // Replace the card with the final formula, and save it to the chat
    const text = ocrBubbleText(finalLatex);
    card.replaceWith(showAIMessage(text));

    await saveAIMessage(text, chat);
    await askGemini(chat);
  });

  card.appendChild(solveButton);
  chatMessages.appendChild(card);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Show the message, save it, run OCR on images, then ask Gemini
async function sendMessage() {
  const message = question.value.trim();
  if (!message && selectedImages.length === 0) return;
  if (sendButton.disabled) return;          // a request is already running

  sendButton.disabled = true;
  let ocrElement = null;

  try {
    if (!currentChat) {
      await createNewChat();
      if (!currentChat) return;
    }

    const chat = currentChat;
    const files = [...selectedImages];
    question.value = "";
    question.style.height = "auto";
    selectedImages = [];
    renderImagePreview();

    if (files.length > 0) await appendAttachmentsToChat(files);
    if (message) appendUserBubble(message);

    // Only images can be read for now (OCR); other files are just stored
    const imageFiles = files.filter(isImageAttachment);
    const otherFiles = files.filter(file => !isImageAttachment(file));
    const dataUrls = await Promise.all(imageFiles.map(readImage));

    if (dataUrls.length > 0) ocrElement = showAIMessage("Reading the image...");
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // OCR and the upload to Storage run at the same time
    const ocrPromise = dataUrls.length > 0
      ? recognizeImages(dataUrls).then(latex => ({ latex }), error => ({ error }))
      : Promise.resolve(null);

    const fileUrls = (await Promise.all(files.map(uploadImage))).filter(Boolean);

    if (!message && fileUrls.length === 0) {
      if (ocrElement) ocrElement.remove();
      return alert("Không tải được tệp lên, tin nhắn chưa được gửi.");
    }
    if (fileUrls.length < files.length) {
      alert("Có tệp không tải lên được (kiểm tra giới hạn MIME của bucket Supabase), tin nhắn sẽ lưu các tệp hợp lệ.");
    }

    chat.messages.push({ role: "user", text: message, images: fileUrls });
    const { error } = await db.from("messages").insert({ chat_id: chat.id, role: "user", text: message, images: fileUrls });
    if (error) showDbError("Không lưu được tin nhắn", error);

    // Name a new chat after its first message
    if (chat.title === "New chat" && message) {
      const title = message.slice(0, 30);
      chat.title = title;
      db.from("chats").update({ title }).eq("id", chat.id)
        .then(result => { if (result.error) console.error(result.error); });
      renderChatHistory();
    }

    if (otherFiles.length > 0 && currentChat === chat) {
      showAIMessage("Note: I can only read images for now, so " +
        otherFiles.map(file => file.name).join(", ") + " was attached but not read.");
    }

    // Step 1: OCR result
    const ocr = await ocrPromise;
    let hasFormula = false;

    if (ocr && ocr.error) {
      setAIText(ocrElement, "OCR error: " + ocr.error.message);
    } else if (ocr) {
      hasFormula = true;

      if (REVIEW_OCR && currentChat === chat) {
        // The user checks the LaTeX; the "Solve" button continues from here
        ocrElement.remove();
        showOCRReview(chat, ocr.latex);
        return;
      }

      const text = ocrBubbleText(ocr.latex);
      setAIText(ocrElement, text);
      await saveAIMessage(text, chat);
    }

    // Nothing for Gemini to answer (no text, and OCR failed or no image)
    if (!message && !hasFormula) return;

    // Step 2: Gemini
    await askGemini(chat);
  } finally {
    sendButton.disabled = false;
  }
}

async function createNewChat() {
  const courseId = currentCourse ? currentCourse.id : null;
  const { data, error } = await db.from("chats").insert({ title: "New chat", course_id: courseId }).select().single();
  if (error) {
    showDbError("Không tạo được chat mới", error);
    return null;
  }

  const newChat = { id: data.id, title: data.title, messages: [], courseId, loaded: true };
  chats.unshift(newChat);
  currentChat = newChat;
  clearChatView();
  renderChatHistory();
  return newChat;
}

async function openChat(id) {
  const chat = chats.find(item => item.id === id);
  if (!chat) return;

  currentChat = chat;
  clearChatView();

  if (!chat.loaded) {
    const { data, error } = await db.from("messages").select("role, text, images").eq("chat_id", chat.id).order("id");
    if (error) return showDbError("Không tải được tin nhắn", error);
    chat.messages = data.map(m => ({ role: m.role, text: m.text, images: m.images || [] }));
    chat.loaded = true;
  }

  if (currentChat !== chat) return;

  for (const m of chat.messages) {
    if (m.role === "user") {
      if (m.images && m.images.length > 0) await appendAttachmentsToChat(m.images);
      if (m.text) appendUserBubble(m.text);
    } else {
      showAIMessage(m.text);
    }
  }
  renderChatHistory();
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

chatContextMenu.addEventListener("click", async e => {
  e.stopPropagation();
  const actBtn = e.target.closest("[data-cact]");
  const chat = menuChat;
  if (!actBtn || !chat) return;

  const act = actBtn.dataset.cact;
  closeChatPopovers();

  if (act === "pin") {
    togglePinChat(chat.id);
  } else if (act === "rename") {
    const title = (prompt("Rename chat", chat.title) || "").trim();
    if (!title || title === chat.title) return;
    const { error } = await db.from("chats").update({ title }).eq("id", chat.id);
    if (error) return showDbError("Không đổi được tên chat", error);
    chat.title = title;
    renderChatHistory();
  } else if (act === "delete") {
    if (!confirm(`Delete "${chat.title}"? This cannot be undone.`)) return;
    await db.from("messages").delete().eq("chat_id", chat.id);
    const { error } = await db.from("chats").delete().eq("id", chat.id);
    if (error) return showDbError("Không xóa được chat", error);

    chats = chats.filter(item => item.id !== chat.id);
    if (currentChat && currentChat.id === chat.id) {
      currentChat = null;
      chatMessages.innerHTML = "";
      const remaining = chats.filter(inCurrentCourse);
      if (remaining.length > 0) await openChat(remaining[0].id);
      else await createNewChat();
    }
    renderChatHistory();
  }
});

function makeChatActions(chat) {
  const box = document.createElement("div");
  box.className = "chat-actions";

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "chat-more-btn";
  moreBtn.title = "More options";
  moreBtn.innerHTML = '<i class="fa-solid fa-ellipsis-vertical"></i>';

  moreBtn.addEventListener("click", e => {
    e.stopPropagation();
    const alreadyOpen = moreBtn.classList.contains("open");
    closeChatPopovers();
    if (alreadyOpen) return;

    menuChat = chat;
    moreBtn.classList.add("open");
    const isPinned = getPinnedIds().includes(chat.id);
    chatContextMenu.innerHTML = `
      <button type="button" data-cact="pin"><i class="fa-solid fa-thumbtack"></i><span>${isPinned ? "Unpin" : "Pin"}</span></button>
      <button type="button" data-cact="rename"><i class="fa-solid fa-pen"></i><span>Rename</span></button>
      <div class="pop-sep"></div>
      <button type="button" class="danger" data-cact="delete"><i class="fa-regular fa-trash-can"></i><span>Delete</span></button>
    `;

    const r = moreBtn.getBoundingClientRect();
    chatContextMenu.style.top = Math.min(r.bottom + 4, window.innerHeight - 200) + "px";
    chatContextMenu.style.left = Math.min(r.left, window.innerWidth - 225) + "px";
    chatContextMenu.classList.add("show");
  });

  box.appendChild(moreBtn);
  return box;
}

function renderChatHistory() {
  const chatHistory = $("chatHistory");
  const filterLabel = $("chatFilterLabel");
  if (!chatHistory) return;

  chatHistory.innerHTML = "";
  if (filterLabel) filterLabel.textContent = currentCourse ? currentCourse.name : "Chats";

  const pinnedIds = getPinnedIds();
  const q = chatSearchQuery.trim().toLowerCase();

  chats
    .filter(c => inCurrentCourse(c) && (!q || c.title.toLowerCase().includes(q)))
    .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)))
    .forEach(chat => {
      const selected = Boolean(currentChat && currentChat.id === chat.id);
      const pinned = pinnedIds.includes(chat.id);

      const wrapper = document.createElement("div");
      wrapper.className = "chat-history-wrapper" + (selected ? " selected" : "");

      const item = document.createElement("button");
      item.type = "button";
      item.className = "sidebar-item" + (selected ? " selected" : "");
      item.innerHTML = `${pinned ? '<i class="fa-solid fa-thumbtack chat-pin-icon"></i>' : ""}<span></span>`;
      item.querySelector("span").textContent = chat.title;
      item.addEventListener("click", () => openChat(chat.id));

      wrapper.append(item, makeChatActions(chat));
      chatHistory.appendChild(wrapper);
    });
}

/* =========================================================================
   5. COURSES PAGE, PROFILE & SETTINGS MODALS
   ========================================================================= */
const COVERS = {
  "linear algebra": `
    <path d="M0 20h200M0 40h200M0 60h200M0 80h200M25 0v100M50 0v100M75 0v100M100 0v100M125 0v100M150 0v100M175 0v100" stroke="currentColor" stroke-opacity=".09"/>
    <path d="M48 78h62l38-52H86z" fill="var(--rose)" fill-opacity=".42"/>
    <path d="M48 78L96 24M48 78h62" stroke="currentColor" stroke-opacity=".55" stroke-width="1.5" stroke-linecap="round"/>
  `,
  "calculus": `
    <path d="M0 52h200M96 0v100" stroke="currentColor" stroke-opacity=".14"/>
    <path d="M12 82C58 82 70 18 112 32S168 78 190 22" fill="none" stroke="var(--sage)" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M72 56l68-28" stroke="currentColor" stroke-opacity=".45" stroke-width="1.4" stroke-dasharray="4 3" stroke-linecap="round"/>
  `,
  "grid": '<path d="M0 25h200M0 50h200M0 75h200M40 0v100M80 0v100M120 0v100M160 0v100" stroke="currentColor" stroke-opacity=".11"/>'
};

const CARD_STICKERS = [
  '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.1 5.6 5.6 2.1-5.6 2.1-2.1 5.6-2.1-5.6-5.6-2.1 5.6-2.1z"/></svg>',
  '<svg viewBox="0 0 24 24"><use href="#ico-paw"/></svg>'
];

async function loadSavedData() {
  const [coursesRes, chatsRes] = await Promise.all([
    db.from("courses").select("id, name").order("id"),
    db.from("chats").select("id, title, course_id").order("id", { ascending: false })
  ]);
  if (coursesRes.error) return showDbError("Không tải được danh sách khóa học", coursesRes.error);
  if (chatsRes.error) return showDbError("Không tải được danh sách chat", chatsRes.error);

  courses = coursesRes.data.map(c => ({ id: c.id, name: c.name }));
  chats = chatsRes.data.map(c => ({ id: c.id, title: c.title, courseId: c.course_id, messages: [], loaded: false }));

  for (const name of ["Linear Algebra", "Calculus"]) {
    if (courses.some(c => c.name.toLowerCase() === name.toLowerCase())) continue;
    const { data, error } = await db.from("courses").insert({ name }).select().single();
    if (error) showDbError("Không tạo được course " + name, error);
    else courses.push({ id: data.id, name: data.name });
  }
  renderChatHistory();
}

function openCoursesPage() {
  const grid = $("courseGrid");
  grid.innerHTML = "";
  courses.forEach((course, idx) => {
    const count = chats.filter(c => c.courseId === course.id).length;
    const cover = COVERS[course.name.toLowerCase()] || COVERS.grid;
    const sticker = CARD_STICKERS[idx % CARD_STICKERS.length];
    const card = document.createElement("button");
    card.type = "button";
    card.className = "course-card";
    card.innerHTML = `
      <div class="course-cover"><svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice">${cover}</svg></div>
      <div class="course-meta"><strong></strong><span></span></div>
      <div class="card-orn" aria-hidden="true">
        <div class="card-sticker">${sticker}</div>
        <div class="card-ribbon"></div>
      </div>
    `;
    card.querySelector("strong").textContent = course.name;
    card.querySelector("span").textContent = `${count} ${count === 1 ? "chat" : "chats"}`;
    card.addEventListener("click", () => enterCourse(course));
    grid.appendChild(card);
  });
  coursesPage.hidden = false;
}

async function enterCourse(course) {
  currentCourse = course;
  coursesPage.hidden = true;
  if (!sidebar.classList.contains("active") && window.innerWidth > 768) toggleSidebar(true);
  const first = chats.find(c => c.courseId === course.id);
  if (first) await openChat(first.id);
  else await createNewChat();
  renderChatHistory();
}

$("coursesBack").addEventListener("click", () => {
  coursesPage.hidden = true;
  showLanding();
});

function openModal(html) {
  modalCard.innerHTML = html;
  modal.classList.add("show");
}

function closeModal() {
  modal.classList.remove("show");
}

modal.addEventListener("click", e => {
  if (e.target === modal) closeModal();
});

async function openProfile() {
  if (!currentUser) return;
  const meta = currentUser.user_metadata || {};
  const scope = chats.filter(c => !currentCourse || c.courseId === currentCourse.id);
  openModal(`
    <div class="profile">
      <div class="profile-avatar" id="pAvatar"></div>
      <h2 id="pName"></h2>
      <p id="pEmail"></p>
      <dl>
        <dt>Member since</dt><dd id="pSince"></dd>
        <dt id="pScope"></dt><dd id="pStats">…</dd>
      </dl>
    </div>
  `);

  const q = id => modalCard.querySelector("#" + id);
  setAvatar(q("pAvatar"), meta.avatar_url);
  q("pName").textContent = meta.username || currentUser.email.split("@")[0];
  q("pEmail").textContent = currentUser.email;
  q("pSince").textContent = new Date(currentUser.created_at).toLocaleDateString();
  q("pScope").textContent = currentCourse ? "In " + currentCourse.name : "All chats";

  let msgs = 0;
  if (scope.length) {
    const { count } = await db.from("messages").select("id", { count: "exact", head: true }).in("chat_id", scope.map(c => c.id));
    msgs = count || 0;
  }
  q("pStats").textContent = `${scope.length} chats, ${msgs} messages`;
}

function openSettings() {
  const meta = currentUser.user_metadata || {};
  openModal(`
    <h2>Account settings</h2>
    <label>Avatar</label>
    <div class="set-row">
      <span class="profile-avatar" id="sAvatar"></span>
      <input type="file" id="sFile" accept="image/*">
    </div>
    <label for="sName">Username</label>
    <div class="set-row">
      <input type="text" id="sName" maxlength="20">
      <button type="button" class="modal-btn" id="sSave">Save</button>
    </div>
    <p class="auth-error" id="sMsg" role="alert"></p>
    <button type="button" class="modal-btn danger" id="sDelete">Delete account</button>
  `);

  const q = id => modalCard.querySelector("#" + id);
  const say = (text, ok) => {
    q("sMsg").textContent = text;
    q("sMsg").classList.toggle("info", Boolean(ok));
  };
  setAvatar(q("sAvatar"), meta.avatar_url);
  q("sName").value = meta.username || "";

  const update = async data => {
    const res = await db.auth.updateUser({ data });
    if (res.error) { say(friendlyAuthError(res.error)); return false; }
    currentUser = res.data.user;
    updateAccountUI(currentUser);
    setAvatar(q("sAvatar"), (currentUser.user_metadata || {}).avatar_url);
    say("Saved.", true);
    return true;
  };

  q("sSave").addEventListener("click", async () => {
    const name = q("sName").value.trim();
    if (!USERNAME_RE.test(name)) return say("Username must be 3-20 letters, numbers or underscores.");
    if (name.toLowerCase() !== (meta.username || "").toLowerCase()) {
      const { data: free } = await db.rpc("username_available", { p_username: name });
      if (free === false) return say("This username is taken.");
    }
    await update({ username: name });
  });

  q("sFile").addEventListener("change", async () => {
    const file = q("sFile").files[0];
    if (!file || !file.type.startsWith("image/")) return;
    const url = await uploadImage(file);
    if (!url) return say("Could not upload the image.");
    await update({ avatar_url: url });
  });

  q("sDelete").addEventListener("click", async () => {
    if (!confirm("Delete your account and all its chats? This cannot be undone.")) return;
    const { error } = await db.rpc("delete_my_account");
    if (error) return say(error.message);
    closeModal();
    await db.auth.signOut();
  });
}

/* =========================================================================
   6. WORKSPACE NAVIGATION (SIDEBAR, MINI-RAIL, MENUS & COMPOSER)
   ========================================================================= */
function toggleSidebar(forceOpen) {
  const isOpen = typeof forceOpen === "boolean" ? forceOpen : !sidebar.classList.contains("active");
  sidebar.classList.toggle("active", isOpen);
  app.classList.toggle("sidebar-open", isOpen);
  menuToggle.classList.toggle("active", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
}

function closeAllMenus(keepAttach = false) {
  if (!keepAttach) attachMenu.classList.remove("show");
  accountDropdown.classList.remove("show");
  railGearMenu.classList.remove("show");
  closeChatPopovers();
  if (headUserMenu && headAvatarBtn) {
    headUserMenu.classList.remove("show");
    headAvatarBtn.setAttribute("aria-expanded", "false");
  }
}

document.querySelector(".account-menu").addEventListener("click", e => {
  e.stopPropagation();
  accountDropdown.classList.toggle("show");
});
$("settingsBtn").addEventListener("click", () => { closeAllMenus(); openSettings(); });
$("logoutBtn").addEventListener("click", () => { closeAllMenus(); signOutUser(); });
[".account-avatar", ".account-info"].forEach(sel => {
  document.querySelector(sel).addEventListener("click", openProfile);
});

headAvatarBtn.addEventListener("click", e => {
  e.stopPropagation();
  const willShow = !headUserMenu.classList.contains("show");
  headUserMenu.classList.toggle("show", willShow);
  headAvatarBtn.setAttribute("aria-expanded", String(willShow));
});

headUserMenu.addEventListener("click", e => {
  e.stopPropagation();
  const btn = e.target.closest("[data-head-action]");
  if (!btn) return;
  const action = btn.dataset.headAction;
  closeAllMenus();
  if (action === "courses") { landing.hidden = true; openCoursesPage(); }
  else if (action === "profile") openProfile();
  else if (action === "settings") openSettings();
  else if (action === "logout") signOutUser();
});

(function initWorkspaceControls() {
  const sbSearchWrap = $("sbSearchWrap");
  const sbSearchInput = $("sbSearchInput");
  const railAvatarBtn = $("railAvatarBtn");
  const railGearBtn = $("railGearBtn");
  const sidebarAvatar = document.querySelector(".sidebar-account .account-avatar");

  const syncAvatar = () => { railAvatarBtn.innerHTML = sidebarAvatar.innerHTML; };
  syncAvatar();
  new MutationObserver(syncAvatar).observe(sidebarAvatar, { childList: true, subtree: true });

  if (window.innerWidth > 768) toggleSidebar(true);

  menuToggle.addEventListener("click", () => toggleSidebar());
  $("sbCloseBtn").addEventListener("click", () => toggleSidebar(false));
  document.querySelector(".new-chat-btn").addEventListener("click", createNewChat);
  $("railBackBtn").addEventListener("click", () => { closeAllMenus(); openCoursesPage(); });
  $("railNewChatBtn").addEventListener("click", () => { closeAllMenus(); createNewChat(); });
  railAvatarBtn.addEventListener("click", () => { closeAllMenus(); openProfile(); });

  $("railSearchBtn").addEventListener("click", () => {
    closeAllMenus();
    if (!sidebar.classList.contains("active")) toggleSidebar(true);
    sbSearchWrap.hidden = false;
    setTimeout(() => sbSearchInput.focus(), 80);
  });

  railGearBtn.addEventListener("click", e => {
    e.stopPropagation();
    const willOpen = !railGearMenu.classList.contains("show");
    closeChatPopovers();
    railGearMenu.classList.toggle("show", willOpen);
    if (willOpen) {
      const r = railGearBtn.getBoundingClientRect();
      railGearMenu.style.left = (r.right + 8) + "px";
      railGearMenu.style.top = Math.max(12, r.bottom - 92) + "px";
    }
  });

  railGearMenu.addEventListener("click", e => {
    e.stopPropagation();
    const btn = e.target.closest("[data-rgear]");
    if (!btn) return;
    closeAllMenus();
    if (btn.dataset.rgear === "settings") openSettings();
    else if (btn.dataset.rgear === "logout") signOutUser();
  });

  $("sbSearchBtn").addEventListener("click", () => {
    sbSearchWrap.hidden = !sbSearchWrap.hidden;
    if (!sbSearchWrap.hidden) {
      sbSearchInput.focus();
    } else {
      sbSearchInput.value = "";
      chatSearchQuery = "";
      renderChatHistory();
    }
  });

  sbSearchInput.addEventListener("input", () => {
    chatSearchQuery = sbSearchInput.value;
    renderChatHistory();
  });

  sendButton.addEventListener("click", sendMessage);
  question.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  question.addEventListener("input", () => {
    question.style.height = "auto";
    question.style.height = Math.min(question.scrollHeight, 180) + "px";
  });

  $("chatPrompts")?.addEventListener("click", e => {
    const chip = e.target.closest("[data-prompt]");
    if (!chip) return;
    question.value = chip.dataset.prompt;
    question.dispatchEvent(new Event("input"));
    question.focus();
  });

  document.querySelector(".sb-scroll").addEventListener("scroll", closeChatPopovers);
  window.addEventListener("resize", () => closeAllMenus(true));
  document.addEventListener("click", e => {
    const insideAttach = Boolean(e.target.closest("#attachButton") || e.target.closest("#attachMenu"));
    closeAllMenus(insideAttach);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeModal();
      closeAllMenus();
    }
  });
})();

/* =========================================================================
   7. AUTHENTICATION & SESSION LIFECYCLE
   ========================================================================= */
const authForm = $("authForm");
const authTitle = $("authTitle");
const authSubtitle = $("authSubtitle");
const authSocial = $("authSocial");
const authOr = $("authOr");
const authUsernameField = $("authUsernameField");
const authUsername = $("authUsername");
const authEmailLabel = $("authEmailLabel");
const authEmail = $("authEmail");
const authForgotRow = $("authForgotRow");
const authPassword = $("authPassword");
const authConfirmField = $("authConfirmField");
const authConfirm = $("authConfirm");
const authError = $("authError");
const authSubmit = $("authSubmit");
const authSwitchText = $("authSwitchText");
const authSwitchBtn = $("authSwitchBtn");

$("authCatHit").addEventListener("click", e => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const heart = document.createElement("span");
  heart.className = "cat-heart";
  heart.textContent = "♥";
  e.currentTarget.parentElement.appendChild(heart);
  setTimeout(() => heart.remove(), 950);
});

function setAuthMessage(text, isInfo = false) {
  authError.textContent = text;
  authError.classList.toggle("info", isInfo);
}

function friendlyAuthError(error) {
  const msg = (error.message || "").toLowerCase();
  if (msg.includes("invalid login credentials")) return "Wrong email or password.";
  if (msg.includes("email not confirmed")) return "Please confirm your email first (check your inbox).";
  if (msg.includes("already registered")) return "This email is already registered. Try logging in.";
  if (msg.includes("password should be at least")) return "Password must be at least 6 characters.";
  if (msg.includes("rate limit")) return "Too many attempts. Please wait a few minutes and try again.";
  return error.message || "Something went wrong. Please try again.";
}

function setAuthMode(mode) {
  authMode = mode;
  const isLogin = mode === "login";
  const isReset = mode === "reset";

  authTitle.textContent = isReset ? "New password" : isLogin ? "Welcome back" : "Create your account";
  authSubtitle.textContent = isReset ? "Choose a new password" : isLogin ? "Log in to continue" : "Sign up to start solving";
  authSubmit.textContent = isReset ? "Save password" : isLogin ? "Log in" : "Sign up";
  authSwitchText.textContent = isLogin ? "No account yet?" : "Already have an account?";
  authSwitchBtn.textContent = isLogin ? "Sign up" : "Log in";
  authEmailLabel.textContent = isLogin ? "Email or username" : "Email";

  authConfirmField.hidden = isLogin;
  authUsernameField.hidden = mode !== "signup";
  authEmail.closest(".auth-field").hidden = isReset;
  authForgotRow.hidden = !isLogin;
  authSwitchBtn.parentElement.hidden = isReset;
  authSocial.hidden = authOr.hidden = isReset;
  authPassword.autocomplete = isLogin ? "current-password" : "new-password";
  setAuthMessage("");
}

function showLanding() {
  landing.hidden = false;
  authOverlay.classList.remove("show");
}

function showAuthScreen() {
  setAuthMode("login");
  authOverlay.classList.add("show");
  authEmail.focus();
}

function hideAuthScreen() {
  landing.hidden = true;
  authPassword.value = authConfirm.value = "";
  setAuthMessage("");
  authOverlay.classList.remove("show");
}

document.querySelectorAll("[data-auth]").forEach(btn => {
  btn.addEventListener("click", () => {
    if (currentUser) {
      landing.hidden = true;
      openCoursesPage();
      return;
    }
    showAuthScreen();
    setAuthMode(btn.dataset.auth);
  });
});

$("authBack").addEventListener("click", () => { if (!recovering) showLanding(); });
authSwitchBtn.addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login"));

$("authEye").addEventListener("click", e => {
  const show = authPassword.type === "password";
  authPassword.type = authConfirm.type = show ? "text" : "password";
  e.currentTarget.innerHTML = `<i class="fa-regular ${show ? "fa-eye-slash" : "fa-eye"}"></i>`;
});

authOverlay.querySelectorAll("[data-provider]").forEach(btn => {
  btn.addEventListener("click", async () => {
    const { error } = await db.auth.signInWithOAuth({
      provider: btn.dataset.provider,
      options: { redirectTo: location.origin + location.pathname }
    });
    if (error) setAuthMessage(`Sign in with ${btn.dataset.provider} isn't available yet.`);
  });
});

$("authForgot").addEventListener("click", async () => {
  const email = authEmail.value.trim();
  if (!email.includes("@")) return setAuthMessage("Enter your email above, then press Forgot password?");
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) return setAuthMessage(friendlyAuthError(error));
  setAuthMessage("Reset link sent. Check your inbox.", true);
});

authForm.addEventListener("submit", async e => {
  e.preventDefault();
  const email = authEmail.value.trim();
  const password = authPassword.value;
  const username = authUsername.value.trim();

  if (authMode === "login" && !email) return setAuthMessage("Enter your email or username.");
  if (authMode === "signup") {
    if (!email.includes("@")) return setAuthMessage("Please enter a valid email.");
    if (!USERNAME_RE.test(username)) return setAuthMessage("Username must be 3-20 letters, numbers or underscores.");
  }
  if (password.length < 6) return setAuthMessage("Password must be at least 6 characters.");
  if (authMode !== "login" && password !== authConfirm.value) return setAuthMessage("Passwords do not match.");

  authSubmit.disabled = true;
  setAuthMessage("");

  try {
    if (authMode === "reset") {
      const { data, error } = await db.auth.updateUser({ password });
      if (error) return setAuthMessage(friendlyAuthError(error));
      recovering = false;
      history.replaceState(null, "", location.pathname);
      await ensureStarted(data.user);
    } else if (authMode === "login") {
      let loginEmail = email;
      if (!email.includes("@")) {
        const { data: found } = await db.rpc("email_for_username", { p_username: email });
        if (!found) return setAuthMessage("Wrong username or password.");
        loginEmail = found;
      }
      const { data, error } = await db.auth.signInWithPassword({ email: loginEmail, password });
      if (error) return setAuthMessage(friendlyAuthError(error));
      await ensureStarted(data.user);
    } else {
      const { data: free } = await db.rpc("username_available", { p_username: username });
      if (free === false) return setAuthMessage("This username is taken.");

      const { data, error } = await db.auth.signUp({ email, password, options: { data: { username } } });
      if (error) return setAuthMessage(friendlyAuthError(error));

      if (data.session) {
        await ensureStarted(data.session.user);
      } else {
        setAuthMode("login");
        setAuthMessage("Account created. Please check your email to confirm, then log in.", true);
      }
    }
  } finally {
    authSubmit.disabled = false;
  }
});

function updateAccountUI(user) {
  const displayName = user
    ? ((user.user_metadata && user.user_metadata.username) || user.email.split("@")[0])
    : "Anonymous";
  const avatarUrl = user && user.user_metadata && user.user_metadata.avatar_url;

  const info = document.querySelector(".account-info");
  if (info) {
    info.querySelector("h3").textContent = displayName;
    let emailEl = info.querySelector("p");
    if (!emailEl) {
      emailEl = document.createElement("p");
      info.appendChild(emailEl);
    }
    emailEl.textContent = user ? user.email : "";
  }

  setAvatar(document.querySelector(".account-avatar"), avatarUrl);
  document.querySelectorAll(".l-auth [data-auth]").forEach(btn => { btn.hidden = Boolean(user); });

  const headUser = $("headUser");
  if (headUser) {
    headUser.hidden = !user;
    setAvatar(headAvatarBtn, avatarUrl);
    headAvatarBtn.setAttribute("aria-expanded", "false");
    setAvatar($("headMenuPic"), avatarUrl);
    $("headMenuName").textContent = displayName;
    $("headMenuEmail").textContent = user ? user.email : "";
    headUserMenu.classList.remove("show");
  }
}

async function startApp(user) {
  currentUser = user;
  hideAuthScreen();
  updateAccountUI(user);
  showLanding();
  await loadSavedData();
}

function ensureStarted(user) {
  return currentUser && currentUser.id === user.id ? Promise.resolve() : startApp(user);
}

function resetApp() {
  currentUser = currentChat = currentCourse = null;
  chats = [];
  courses = [];
  coursesPage.hidden = true;
  clearChatView();
  renderChatHistory();
  updateAccountUI(null);
  showLanding();
}

async function initAuth() {
  const { data } = await db.auth.getSession();
  if (recovering) {
    showAuthScreen();
    setAuthMode("reset");
  } else if (data.session) {
    await ensureStarted(data.session.user);
  } else {
    showLanding();
  }

  db.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === "PASSWORD_RECOVERY") {
        recovering = true;
        showAuthScreen();
        setAuthMode("reset");
        return;
      }
      if (recovering) return;
      if (session && session.user) ensureStarted(session.user);
      else if (currentUser) resetApp();
    }, 0);
  });
}

/* =========================================================================
   8. LANDING PAGE INTERACTIVE VISUALS (HERO CURVE, WORKED CARD & GRAPHS)
   ========================================================================= */
(function initHeroCurve() {
  const formulaEl = $("l-formula");
  const drawFormula = () => renderTex(formulaEl, "x(t)=\\sin(3t+\\varphi)\\,e^{-kt},\\; y(t)=\\sin(2t)\\,e^{-kt}");
  if (typeof katex === "undefined") window.addEventListener("load", drawFormula, { once: true });
  else drawFormula();

  const cv = $("curve");
  const ctx = cv.getContext("2d");
  const K = 0.12, PHI = 0.8, N = 900, T = 6 * Math.PI, pts = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * T;
    const d = Math.exp(-K * t);
    pts.push([Math.sin(3 * t + PHI) * d, Math.sin(2 * t) * d, (t / T - 0.5) * 2.2]);
  }

  let yaw = 0.6, pitch = 0.35, drag = null;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function draw() {
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const s = Math.min(w, h) * 0.42;
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.dataset.theme === "dark";
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const P = pts.map(([x, y, z]) => {
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      return [w / 2 + x1 * s, h / 2 + (y * cp - z1 * sp) * s, y * sp + z1 * cp];
    });

    ctx.lineCap = "round";
    for (let i = 1; i < P.length; i++) {
      const f = Math.max(0, Math.min(1, (P[i][2] + 1.5) / 3));
      if (isDark) {
        const r = Math.round(201 + 43 * f);
        const g = Math.round(143 + 56 * f);
        const b = Math.round(143 - 20 * f);
        ctx.strokeStyle = `rgba(${r},${g},${b},${0.06 + 0.22 * f})`;
      } else {
        ctx.strokeStyle = `rgba(90,66,77,${0.06 + 0.22 * f})`;
      }
      ctx.lineWidth = 0.7 + 1.3 * f;
      ctx.beginPath();
      ctx.moveTo(P[i - 1][0], P[i - 1][1]);
      ctx.lineTo(P[i][0], P[i][1]);
      ctx.stroke();
    }
  }

  function frame() {
    if (!landing.hidden && syncCanvasSize(cv, ctx)) {
      if (!drag && !reduce) yaw += 0.003;
      draw();
    }
    requestAnimationFrame(frame);
  }

  cv.addEventListener("pointerdown", e => {
    drag = [e.clientX, e.clientY];
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    if (!drag) return;
    yaw += (e.clientX - drag[0]) * 0.008;
    pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag[1]) * 0.008));
    drag = [e.clientX, e.clientY];
  });
  ["pointerup", "pointercancel"].forEach(ev => cv.addEventListener(ev, () => { drag = null; }));
  frame();
})();

(function initWorkedDemo() {
  const box = $("l-demo");
  if (!box) return;

  const PROBLEMS = [
    {
      tag: "Evaluate",
      q: "\\int_0^{\\pi} x\\sin x\\,dx",
      steps: [
        { note: "Integrate by parts (u = x, dv = sin x dx)", tex: "\\big[-x\\cos x\\big]_0^{\\pi} + \\int_0^{\\pi} \\cos x\\,dx" },
        { note: "Evaluate boundary terms", tex: "(-\\pi\\cos\\pi + 0) + \\big[\\sin x\\big]_0^{\\pi}" },
        { note: "Final answer", tex: "\\pi", answer: true }
      ]
    },
    {
      tag: "Solve",
      q: "2x^2 - 7x + 3 = 0",
      steps: [
        { note: "Compute discriminant Δ = b² − 4ac", tex: "\\Delta = (-7)^2 - 4(2)(3) = 25" },
        { note: "Apply the quadratic formula", tex: "x = \\dfrac{7 \\pm \\sqrt{25}}{4} = \\dfrac{7 \\pm 5}{4}" },
        { note: "Final answer", tex: "x = 3 \\quad \\text{or} \\quad x = \\tfrac{1}{2}", answer: true }
      ]
    },
    {
      tag: "Find",
      q: "\\text{Eigenvalues of } A = \\bigl(\\begin{smallmatrix} 4 & 1 \\\\ 2 & 3 \\end{smallmatrix}\\bigr)",
      steps: [
        { note: "Characteristic equation det(A − λI) = 0", tex: "(4 - \\lambda)(3 - \\lambda) - 2 = 0" },
        { note: "Expand and factor", tex: "\\lambda^2 - 7\\lambda + 10 = (\\lambda - 5)(\\lambda - 2) = 0" },
        { note: "Final answer", tex: "\\lambda_1 = 5, \\quad \\lambda_2 = 2", answer: true }
      ]
    },
    {
      tag: "Differentiate",
      q: "\\dfrac{d}{dx}\\left(x^2 e^{3x}\\right)",
      steps: [
        { note: "Apply product rule (uv)′ = u′v + uv′", tex: "(x^2)' e^{3x} + x^2 (e^{3x})'" },
        { note: "Differentiate each factor", tex: "2x e^{3x} + 3x^2 e^{3x}" },
        { note: "Final answer", tex: "x(3x + 2)e^{3x}", answer: true }
      ]
    }
  ];

  box.innerHTML = `
    <div class="work-head">
      <div class="work-prob"><span class="work-tag"></span><span class="work-q"></span></div>
      <div class="work-dots" role="tablist" aria-label="Sample problems">
        ${PROBLEMS.map((_, i) => `<button type="button" class="work-dot${i === 0 ? " active" : ""}" data-idx="${i}">${i + 1}</button>`).join("")}
      </div>
    </div>
    <div class="work-body"></div>
  `;

  const tagEl = box.querySelector(".work-tag");
  const qEl = box.querySelector(".work-q");
  const bodyEl = box.querySelector(".work-body");
  const dots = box.querySelectorAll(".work-dot");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let current = 0, stepTimer = null, cycleTimer = null;

  function showProblem(idx, manual) {
    current = idx;
    dots.forEach((d, i) => d.classList.toggle("active", i === idx));

    const p = PROBLEMS[idx];
    tagEl.textContent = p.tag;
    renderTex(qEl, p.q);

    bodyEl.innerHTML = p.steps.map((s, i) => `
      <div class="work-step${s.answer ? " is-answer" : ""}${i === 0 ? " current" : ""}">
        <span class="work-num">${s.answer ? '<i class="fa-solid fa-check"></i>' : i + 1}</span>
        <div class="work-content"><span class="work-note">${s.note}</span><div class="work-math"></div></div>
      </div>
    `).join("");

    const rows = bodyEl.querySelectorAll(".work-step");
    rows.forEach((row, i) => renderTex(row.querySelector(".work-math"), p.steps[i].tex));

    clearInterval(stepTimer);
    clearTimeout(cycleTimer);

    if (!reduce) {
      let sIdx = 0;
      stepTimer = setInterval(() => {
        if (landing.hidden) return;
        sIdx = (sIdx + 1) % rows.length;
        rows.forEach((r, i) => r.classList.toggle("current", i === sIdx));
      }, 1700);
    }

    cycleTimer = setTimeout(function next() {
      if (landing.hidden) {
        cycleTimer = setTimeout(next, 2000);
        return;
      }
      bodyEl.classList.add("fading");
      qEl.classList.add("fading");
      setTimeout(() => {
        showProblem((current + 1) % PROBLEMS.length, false);
        bodyEl.classList.remove("fading");
        qEl.classList.remove("fading");
      }, 240);
    }, manual ? 11000 : 5400);
  }

  dots.forEach(btn => btn.addEventListener("click", () => showProblem(Number(btn.dataset.idx), true)));
  if (typeof katex === "undefined") window.addEventListener("load", () => showProblem(0, false), { once: true });
  else showProblem(0, false);
})();

(function initCourseGraphs() {
  const box = $("l-cloud");
  if (!box) return;

  box.innerHTML = `
    <div class="graph-tabs" role="tablist" aria-label="Sample courses">
      <button type="button" class="graph-tab active" data-scene="0">Calculus</button>
      <button type="button" class="graph-tab" data-scene="1">Linear Algebra</button>
      <button type="button" class="graph-tab" data-scene="2">Trigonometry</button>
    </div>
    <canvas class="graph-canvas"></canvas>
    <div class="graph-caption"></div>
  `;

  const cv = box.querySelector(".graph-canvas");
  const ctx = cv.getContext("2d");
  const caption = box.querySelector(".graph-caption");
  const tabs = box.querySelectorAll(".graph-tab");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SCENES = [
    { label: "Definite integral & tangent", tex: "\\int_a^b f(x)\\,dx" },
    { label: "Linear transformation", tex: "\\det\\,[\\,\\vec{u}\\;\\;\\vec{v}\\,]" },
    { label: "Unit circle projection", tex: "y = \\sin\\theta" }
  ];

  let active = 0, t = 0.8, lastSwitch = performance.now(), holdUntil = 0;

  function setCaption(idx) {
    const s = SCENES[idx];
    caption.innerHTML = `<span class="graph-note">${s.label}</span><span class="graph-tex"></span>`;
    renderTex(caption.querySelector(".graph-tex"), s.tex);
  }

  function selectScene(idx, manual) {
    active = idx;
    tabs.forEach((b, i) => b.classList.toggle("active", i === idx));
    setCaption(idx);
    lastSwitch = performance.now();
    if (manual) holdUntil = lastSwitch + 10000;
  }

  tabs.forEach(btn => btn.addEventListener("click", () => selectScene(Number(btn.dataset.scene), true)));
  setCaption(0);

  function strokeLine(x1, y1, x2, y2, color, width, dash = []) {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawArrow(x1, y1, x2, y2, color, width) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const head = 7;
    strokeLine(x1, y1, x2, y2, color, width);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(a - 0.42), y2 - head * Math.sin(a - 0.42));
    ctx.lineTo(x2 - head * Math.cos(a + 0.42), y2 - head * Math.sin(a + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  function fillPoly(pts, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }

  function drawDot(x, y, r, fill, stroke, width = 0) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function draw() {
    if (!syncCanvasSize(cv, ctx)) return;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const isDark = document.documentElement.dataset.theme === "dark";

    const gridCol = isDark ? "rgba(241,230,214,0.05)" : "rgba(58,42,51,0.065)";
    const axisCol = isDark ? "rgba(241,230,214,0.22)" : "rgba(58,42,51,0.24)";
    const inkCol = isDark ? "#F1E6D6" : "#3A2A33";
    const paperCol = isDark ? "#2A2140" : "#F8EEDD";
    const coral = isDark ? "#FF7A5C" : "#D9623F";
    const coralFill = isDark ? "rgba(201,143,143,0.22)" : "rgba(217,165,160,0.28)";
    const sage = isDark ? "#8FA58F" : "#6D8060";
    const sageFill = isDark ? "rgba(143,165,143,0.18)" : "rgba(169,183,156,0.28)";

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (w % 28) / 2; x < w; x += 28) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = (h % 28) / 2; y < h; y += 28) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    if (active === 0) {
      const ox = w * 0.14, oy = h * 0.74, spanX = w * 0.74, scaleY = h * 0.25, uMax = 5.0;
      const f = u => 0.92 + 0.52 * Math.sin(u) + 0.18 * Math.cos(2 * u);
      const df = u => 0.52 * Math.cos(u) - 0.36 * Math.sin(2 * u);
      const toX = u => ox + (u / uMax) * spanX;
      const toY = u => oy - f(u) * scaleY;
      const a = 0.75, b = 2.65 + 1.05 * Math.sin(t * 0.9);

      drawArrow(w * 0.08, oy, w * 0.92, oy, axisCol, 1.3);
      drawArrow(ox, h * 0.83, ox, h * 0.20, axisCol, 1.3);

      const areaPts = [[toX(a), oy]];
      for (let i = 0; i <= 60; i++) {
        const u = a + (b - a) * (i / 60);
        areaPts.push([toX(u), toY(u)]);
      }
      areaPts.push([toX(b), oy]);
      fillPoly(areaPts, coralFill);

      strokeLine(toX(a), oy, toX(a), toY(a), axisCol, 1.2, [4, 4]);
      strokeLine(toX(b), oy, toX(b), toY(b), axisCol, 1.2, [4, 4]);

      ctx.strokeStyle = coral;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const u = uMax * (i / 100);
        i === 0 ? ctx.moveTo(toX(u), toY(u)) : ctx.lineTo(toX(u), toY(u));
      }
      ctx.stroke();

      const slope = (-df(b) * scaleY) / (spanX / uMax);
      const px = toX(b), py = toY(b);
      strokeLine(px - 46, py - slope * 46, px + 46, py + slope * 46, sage, 1.8);
      drawDot(px, py, 4.5, paperCol, inkCol, 2);
    } else if (active === 1) {
      const ox = w * 0.34, oy = h * 0.72, U = Math.min(w, h) * 0.19;
      drawArrow(w * 0.14, oy, w * 0.88, oy, axisCol, 1.3);
      drawArrow(ox, h * 0.84, ox, h * 0.20, axisCol, 1.3);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = axisCol;
      ctx.strokeRect(ox, oy - U, U, U);
      ctx.restore();

      const ux = 1.45 + 0.25 * Math.cos(t), uy = 0.28 + 0.20 * Math.sin(t);
      const vx = 0.42 + 0.24 * Math.sin(t * 0.8), vy = 1.15 + 0.18 * Math.cos(t * 0.8);
      const P0 = [ox, oy];
      const Pu = [ox + ux * U, oy - uy * U];
      const Pv = [ox + vx * U, oy - vy * U];
      const Puv = [ox + (ux + vx) * U, oy - (uy + vy) * U];

      fillPoly([P0, Pu, Puv, Pv], coralFill);
      strokeLine(Pu[0], Pu[1], Puv[0], Puv[1], axisCol, 1.3, [4, 4]);
      strokeLine(Pv[0], Pv[1], Puv[0], Puv[1], axisCol, 1.3, [4, 4]);
      drawArrow(P0[0], P0[1], Pu[0], Pu[1], coral, 2.2);
      drawArrow(P0[0], P0[1], Pv[0], Pv[1], sage, 2.2);
      drawDot(Puv[0], Puv[1], 3.5, inkCol);
    } else {
      const cx = w * 0.24, cy = h * 0.56, R = Math.min(w * 0.13, h * 0.22), theta = t * 1.35;
      const px = cx + R * Math.cos(theta), py = cy - R * Math.sin(theta);
      const wx0 = w * 0.44, wSpan = w * 0.45;

      drawArrow(cx - R * 1.35, cy, w * 0.92, cy, axisCol, 1.3);
      drawArrow(cx, cy + R * 1.35, cx, cy - R * 1.35, axisCol, 1.3);
      ctx.strokeStyle = axisCol;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      fillPoly([[cx, cy], [px, cy], [px, py]], sageFill);
      strokeLine(px, cy, px, py, sage, 2);
      strokeLine(cx, cy, px, py, inkCol, 1.8);
      strokeLine(px, py, wx0, py, coral, 1.3, [4, 4]);

      ctx.strokeStyle = coral;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const frac = i / 90;
        const x = wx0 + frac * wSpan;
        const y = cy - R * Math.sin(theta - frac * Math.PI * 2.2);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();

      drawDot(px, py, 4, paperCol, coral, 2);
      drawDot(wx0, py, 4, paperCol, coral, 2);
    }
  }

  function frame(now) {
    if (!landing.hidden) {
      if (!reduce) {
        t += 0.018;
        if (now > holdUntil && now - lastSwitch > 5500) {
          selectScene((active + 1) % SCENES.length, false);
        }
      }
      draw();
    }
    requestAnimationFrame(frame);
  }

  if (typeof katex === "undefined") window.addEventListener("load", () => setCaption(active), { once: true });
  requestAnimationFrame(frame);
})();

initAuth();