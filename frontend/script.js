/* Mở sidebar */
const app = document.querySelector(".app");
const sidebar = document.getElementById("sidebar");
const menuToggle = document.querySelector(".menu-btn");

menuToggle.addEventListener("click", () => {
    sidebar.classList.toggle("active");
    app.classList.toggle("sidebar-open");
    menuToggle.classList.toggle("active");

    const isOpen = sidebar.classList.contains("active");
    const icon = menuToggle.querySelector("i");

    icon.classList.toggle("fa-chevron-left", !isOpen);
    icon.classList.toggle("fa-chevron-right", isOpen);

    menuToggle.setAttribute("aria-expanded", isOpen);
});

/* Mở attach option */
const attachButton = document.getElementById("attachButton");
const attachMenu = document.getElementById("attachMenu");

attachButton.addEventListener("click", function () {
    attachMenu.classList.toggle("show");
});

/* CHAT SYSTEM */

const question = document.getElementById("question");
const chatMessages = document.getElementById("chatMessages");
const sendButton = document.getElementById("sendButton");

/* AI MESSAGES */

const API_URL = "http://127.0.0.1:5000/api/chat";
const OCR_URL = "http://127.0.0.1:5000/api/ocr";

// true  = show the recognized LaTeX in an editable box and wait for "Solve"
// false = send the OCR result straight to Gemini
const REVIEW_OCR = true;

// Send each image to UniMERNet (through Flask) and get LaTeX back
async function recognizeImages(images) {
    const results = [];

    for (const image of images) {
        const response = await fetch(OCR_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image }),
            signal: AbortSignal.timeout(180000)   // first run loads the model: be patient
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "OCR failed");

        results.push(data.latex);
    }

    return results;
}

// Text shown in the chat for recognized formulas
function ocrBubbleText(latexList) {
    return "Recognized from image:\n" + latexList
        .map((latex, i) =>
            (latexList.length > 1 ? "Image " + (i + 1) + ": " : "") + "$$" + latex + "$$")
        .join("\n");
}

// Text that Gemini receives for a user message (typed text + OCR result)
function textForGemini(message) {
    const latex = message.latex || [];
    const formulas = latex.map(l => "$$" + l + "$$").join("\n");

    if (latex.length === 0) return message.text || "";

    if (!message.text) {
        return "Solve the following. It was read from an image by OCR and may contain small errors:\n" + formulas;
    }

    return message.text +
        "\n\nAttached image, read by OCR (may contain small errors):\n" + formulas;
}

function showAIMessage(text) {
    const el = document.createElement("div");
    el.classList.add("ai-message");
    chatMessages.appendChild(el);
    setAIText(el, text);
    return el;
}

// Writes text into a bubble and renders LaTeX with KaTeX
function setAIText(el, text) {
    el.textContent = text;

    if (window.renderMathInElement) {
        renderMathInElement(el, {
            delimiters: [
                { left: "$$", right: "$$", display: true },
                { left: "\\[", right: "\\]", display: true },
                { left: "$", right: "$", display: false },
                { left: "\\(", right: "\\)", display: false }
            ],
            throwOnError: false
        });
    }

    chatMessages.scrollTop = chatMessages.scrollHeight;
}

/* ASK GEMINI */

async function askGemini(chat) {

    const aiElement = showAIMessage("Thinking...");
    sendButton.disabled = true;

    try {
        const history = chat.messages
            .map(m => ({
                role: m.role === "user" ? "user" : "model",
                text: m.role === "user" ? textForGemini(m) : m.text
            }))
            .filter(m => m.text);

        const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ history }),
            signal: AbortSignal.timeout(180000)
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Request failed");

        setAIText(aiElement, data.answer);
        chat.messages.push({ role: "ai", text: data.answer });
        saveCurrentChat();

    } catch (error) {
        setAIText(aiElement, "Error: " + error.message);
    } finally {
        sendButton.disabled = false;
    }
}

/* OCR REVIEW CARD: check / fix the LaTeX before it goes to Gemini */

function showOCRReview(chat, userMessage) {

    const card = document.createElement("div");
    card.classList.add("ai-message", "ocr-review");

    const title = document.createElement("div");
    title.classList.add("ocr-review-title");
    title.textContent = "Recognized from image. Check it and fix any mistakes:";
    card.appendChild(title);

    const fields = [];

    userMessage.latex.forEach((latex, index) => {

        const preview = document.createElement("div");
        preview.classList.add("ocr-preview");

        const input = document.createElement("textarea");
        input.classList.add("ocr-input");
        input.value = latex;
        input.rows = 3;
        input.spellcheck = false;

        const renderPreview = () => {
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

    const solveButton = document.createElement("button");
    solveButton.type = "button";
    solveButton.classList.add("ocr-solve");
    solveButton.textContent = "Solve";

    solveButton.addEventListener("click", () => {

        // Use the (possibly edited) text
        userMessage.latex = fields.map(f => f.value.trim()).filter(Boolean);
        saveCurrentChat();

        // Replace the card with a plain bubble showing the final formula
        card.replaceWith(showAIMessage(
            userMessage.latex.length
                ? ocrBubbleText(userMessage.latex)
                : "(no formula)"
        ));

        if (userMessage.latex.length > 0 || userMessage.text) {
            askGemini(chat);
        }

    });

    card.appendChild(solveButton);
    chatMessages.appendChild(card);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

/* SEND MESSAGE */

async function sendMessage() {

    const message = question.value.trim();

    // Nothing to send
    if (!message && selectedImages.length === 0) return;

    const chatAtSend = currentChat;
    sendButton.disabled = true;

    // Read images once
    const images = await Promise.all(selectedImages.map(readImage));

    // Show the user's text
    if (message) {
        const messageElement = document.createElement("div");
        messageElement.classList.add("user-message");
        messageElement.textContent = message;
        chatMessages.appendChild(messageElement);
    }

    // Show the user's images
    if (images.length > 0) {
        const imageContainer = document.createElement("div");
        imageContainer.classList.add("user-images");

        images.forEach(src => {
            const img = document.createElement("img");
            img.src = src;
            imageContainer.appendChild(img);
        });

        chatMessages.appendChild(imageContainer);
    }

    // Save the user's message (latex is filled in after OCR)
    const userMessage = { role: "user", text: message, images, latex: [] };
    chatAtSend.messages.push(userMessage);

    // Name the chat after its first message
    if (chatAtSend.title === "New chat" && message) {
        chatAtSend.title = message.slice(0, 30);
    }

    // Clear the input
    question.value = "";
    selectedImages = [];
    renderImagePreview();
    saveCurrentChat();
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {

        // Step 1: OCR (image -> LaTeX)
        if (images.length > 0) {
            const ocrElement = showAIMessage("Reading the image...");

            try {
                userMessage.latex = await recognizeImages(images);
                saveCurrentChat();

                if (REVIEW_OCR) {
                    ocrElement.remove();
                    showOCRReview(chatAtSend, userMessage);
                    return;                      // wait for the "Solve" button
                }

                setAIText(ocrElement, ocrBubbleText(userMessage.latex));

            } catch (error) {
                setAIText(ocrElement, "OCR error: " + error.message);
            }
        }

        // Nothing for Gemini to answer (no text and OCR failed)
        if (!message && userMessage.latex.length === 0) return;

        // Step 2: ask Gemini
        await askGemini(chatAtSend);

    } finally {
        sendButton.disabled = false;
    }
}

// Click the send button
sendButton.addEventListener("click", sendMessage);

// Press Enter to send (Shift+Enter = new line)
question.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
});

function readImage(file) {

    return new Promise((resolve, reject) => {

        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);

        reader.onerror = reject;

        reader.readAsDataURL(file);

    });

}

/* IMAGE ATTACHMENT */

const fileInput = document.getElementById("fileInput");
const imageOption = document.getElementById("imageOption");
const filePreview = document.getElementById("filePreview");

let selectedImages = [];

// Bấm icon hình ảnh
imageOption.addEventListener("click", () => {
    fileInput.click();
    attachMenu.classList.remove("show");
});

// Khi người dùng chọn ảnh
fileInput.addEventListener("change", () => {

    const files = Array.from(fileInput.files);

    files.forEach(file => {

        if (!file.type.startsWith("image/")) return;

        selectedImages.push(file);

    });

    renderImagePreview();

    // Cho phép chọn lại cùng một ảnh
    fileInput.value = "";

});

// Hiển thị preview
function renderImagePreview() {

    filePreview.innerHTML = "";

    selectedImages.forEach((file, index) => {

        const reader = new FileReader();

        reader.onload = function(event) {

            const item = document.createElement("div");
            item.classList.add("preview-item");

            const img = document.createElement("img");
            img.src = event.target.result;

            const removeButton = document.createElement("button");
            removeButton.classList.add("remove-image");
            removeButton.innerHTML = "&times;";
            removeButton.type = "button";

            removeButton.addEventListener("click", () => {

                selectedImages.splice(index, 1);

                renderImagePreview();

            });

            item.appendChild(img);
            item.appendChild(removeButton);

            filePreview.appendChild(item);

        };

        reader.readAsDataURL(file);

    });

}

/* CHAT MANAGEMENT */

let chats = [];
let courses = [];

let currentChat = null;

let chatIdCounter = 1;
let courseIdCounter = 1;


// Tạo cuộc trò chuyện mới
function createNewChat() {

    const newChat = {

        id: chatIdCounter++,

        title: "New chat",

        messages: [],

        courseId: null

    };

    chats.unshift(newChat);

    currentChat = newChat;

    chatMessages.innerHTML = "";

    question.value = "";

    selectedImages = [];

    renderImagePreview();

    renderChatHistory();

    renderCourses();
    saveCurrentChat();

    return newChat;

}


// Lưu chat hiện tại
function saveCurrentChat() {

    try {
        localStorage.setItem("mathChats", JSON.stringify(chats));
        localStorage.setItem("mathCourses", JSON.stringify(courses));
        localStorage.setItem("chatIdCounter", chatIdCounter);
        localStorage.setItem("courseIdCounter", courseIdCounter);
    } catch (error) {
        console.warn("Could not save chats (storage full?):", error);
    }

    renderChatHistory();

}


// Hiển thị danh sách chat
function renderChatHistory() {

    const chatHistory = document.getElementById("chatHistory");

    chatHistory.innerHTML = "";

    chats
        .filter(chat => chat.courseId === null)
        .forEach(chat => {

            const wrapper = document.createElement("div");

            wrapper.classList.add("chat-history-wrapper");

            // Nút mở chat
            const item = document.createElement("button");

            item.classList.add("sidebar-item");

            if (currentChat && currentChat.id === chat.id) {
                item.classList.add("selected");
            }

            item.innerHTML = `
                <i class="fa-regular fa-message"></i>
                <span></span>
            `;

            item.querySelector("span").textContent = chat.title;

            item.addEventListener("click", () => {
                openChat(chat.id);
            });

            // Chọn course
            const select = document.createElement("select");

            select.classList.add("move-chat-select");

            select.innerHTML = `
                <option value="">⋯</option>
            `;

            courses.forEach(course => {

                const option = document.createElement("option");

                option.value = course.id;

                option.textContent = course.name;

                select.appendChild(option);

            });

            select.addEventListener("change", () => {

                if (!select.value) return;

                chat.courseId = Number(select.value);

                renderChatHistory();

                renderCourses();

                saveCurrentChat();

            });

            wrapper.appendChild(item);

            wrapper.appendChild(select);

            chatHistory.appendChild(wrapper);

        });

}

/* LOAD SAVED DATA */

function loadSavedData() {

    const savedChats = localStorage.getItem("mathChats");

    const savedCourses = localStorage.getItem("mathCourses");

    if (savedChats) {
        chats = JSON.parse(savedChats);
    }

    if (savedCourses) {
        courses = JSON.parse(savedCourses);
    }

    chatIdCounter = Number(
        localStorage.getItem("chatIdCounter")
    ) || 1;

    courseIdCounter = Number(
        localStorage.getItem("courseIdCounter")
    ) || 1;

    // Khôi phục cuộc trò chuyện gần nhất
    if (chats.length > 0) {

        openChat(chats[0].id);

    } else {

        createNewChat();

    }

    renderCourses();

    renderChatHistory();

}

// Mở lại một cuộc trò chuyện
function openChat(id) {

    const chat = chats.find(item => item.id === id);

    if (!chat) return;

    currentChat = chat;

    chatMessages.innerHTML = "";

    question.value = "";

    selectedImages = [];

    renderImagePreview();

    // Hiển thị lại toàn bộ tin nhắn
    chat.messages.forEach(message => {

        if (message.role === "user") {

            if (message.text) {

                const bubble = document.createElement("div");

                bubble.classList.add("user-message");

                bubble.textContent = message.text;

                chatMessages.appendChild(bubble);

            }

            if (message.images && message.images.length > 0) {

                const container = document.createElement("div");

                container.classList.add("user-images");

                message.images.forEach(image => {

                    const img = document.createElement("img");

                    img.src = image;

                    container.appendChild(img);

                });

                chatMessages.appendChild(container);

            }

            if (message.latex && message.latex.length > 0) {

                showAIMessage(ocrBubbleText(message.latex));

            }

        } else {

            showAIMessage(message.text);

        }

    });

    renderChatHistory();

    chatMessages.scrollTop = chatMessages.scrollHeight;

    renderCourses();

}


// Nút New chat
document.querySelector(".new-chat-btn")
    .addEventListener("click", () => {

        createNewChat();

    });



/* COURSE MANAGEMENT */

const addCategoryBtn = document.getElementById("addCategoryBtn");

const coursePopup = document.getElementById("coursePopup");

const courseName = document.getElementById("courseName");

const createCourseBtn = document.getElementById("createCourseBtn");

const cancelCourseBtn = document.getElementById("cancelCourseBtn");


// Mở floating panel
addCategoryBtn.addEventListener("click", () => {

    coursePopup.classList.toggle("show");

    if (coursePopup.classList.contains("show")) {
        courseName.focus();
    }

});


// Đóng panel
cancelCourseBtn.addEventListener("click", () => {

    coursePopup.classList.remove("show");

    courseName.value = "";

});


// Tạo course
function createCourse() {

    const name = courseName.value.trim();

    if (!name) return;

    const newCourse = {

        id: courseIdCounter++,

        name: name

    };

    courses.push(newCourse);

    renderCourses();

    saveCurrentChat();

    coursePopup.classList.remove("show");

    courseName.value = "";

}


// Bấm Create
createCourseBtn.addEventListener("click", createCourse);


// Nhấn Enter để tạo course
courseName.addEventListener("keydown", event => {

    if (event.key === "Enter") {
        createCourse();
    }

});


// Hiển thị danh sách course
function renderCourses() {

    const categoryList = document.getElementById("categoryList");

    categoryList.innerHTML = "";

    courses.forEach(course => {

        const courseWrapper = document.createElement("div");

        courseWrapper.classList.add("course-wrapper");

        // Nút tên course
        const courseButton = document.createElement("button");

        courseButton.classList.add("sidebar-item", "course-item");

        courseButton.innerHTML = `
            <i class="fa-regular fa-folder"></i>
            <span></span>
            <i class="fa-solid fa-chevron-down course-arrow"></i>
        `;

        courseButton.querySelector("span").textContent = course.name;

        // Khu vực chat thuộc course
        const courseChats = document.createElement("div");

        courseChats.classList.add("course-chats");

        const chatsInCourse = chats.filter(
            chat => chat.courseId === course.id
        );

        chatsInCourse.forEach(chat => {

            const chatButton = document.createElement("button");

            chatButton.classList.add("course-chat-item");

            chatButton.textContent = chat.title;

            if (currentChat && currentChat.id === chat.id) {
                chatButton.classList.add("selected");
            }

            chatButton.addEventListener("click", () => {
                openChat(chat.id);
            });

            courseChats.appendChild(chatButton);

        });

        // Mở / đóng danh sách chat
        courseButton.addEventListener("click", () => {

            courseChats.classList.toggle("show");

            courseButton.classList.toggle("expanded");

        });

        courseWrapper.appendChild(courseButton);

        courseWrapper.appendChild(courseChats);

        categoryList.appendChild(courseWrapper);

    });

}

// Khởi tạo chat đầu tiên (must stay at the very end)
loadSavedData();