(function () {
  "use strict";

  const C = window.CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const hero = $("hero");
  const chat = $("chat");
  const heroForm = $("hero-form");
  const chatForm = $("chat-form");
  const heroInput = $("hero-input");
  const chatInput = $("chat-input");
  const heroCount = $("hero-count");
  const chatCount = $("chat-count");
  const messagesElement = $("messages");
  const statusElement = $("status");
  const drawer = $("drawer");
  const scrim = $("scrim");
  const storageKey = "engpsy-hw3-chat-v1";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const demoMode = new URLSearchParams(window.location.search).has("demo");
  const projectReady = Boolean(C.PROJECT && C.PROJECT !== "ABC234" && C.PROJECT !== "REPLACE_ME");
  const canChat = projectReady || demoMode;
  const state = {
    messages: [],
    sources: new Map(),
    session: window.newSession(),
    busy: false,
    error: null
  };

  let ocean = null;
  let paused = reducedMotion.matches;

  const course = [
    ["W01", "学科起源", "事故调查与以人为中心的设计"],
    ["W02", "研究方法", "实验、绩效测量与效度"],
    ["W03", "信号检测论", "d′、c 与 ROC"],
    ["W04", "工程应用", "警报、警戒与机器学习"],
    ["W05", "选择性注意", "SEEV、变化盲与非注意盲"],
    ["W06", "视觉搜索", "特征搜索、FIT 与 PCP"],
    ["W07", "显示设计", "图形知觉、编码与兼容性"],
    ["W08", "空间认知", "心理旋转与态势感知"],
    ["W09", "工作记忆", "多成分模型与容量"],
    ["W10", "工作负荷", "多资源理论与测量"]
  ];

  const demoAnswer = [
    "一句话：**d′ 衡量你能不能分清信号与噪声，c 衡量你更愿意说“有信号”还是“没有”**。",
    "",
    "`d′ = z(H) − z(FA)`，看的是区分能力；`c = −[z(H) + z(FA)] / 2`，看的是判断标准。击中率高不一定代表敏感性强，因为如果虚报率也高，可能只是标准变宽松。",
    "",
    "在医疗警报中，降低门槛会让更多真实危险被报告，但也会带来更多假报警。设计时要同时考虑漏报和虚报的代价。",
    "",
    "【出处】W03 信号检测论课件；W04 工程应用课件。"
  ].join("\n");

  function icon(path) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  }

  function announce(text) {
    statusElement.textContent = "";
    window.setTimeout(() => {
      statusElement.textContent = text;
    }, 20);
  }

  function setupOcean() {
    try {
      ocean = new window.CharacterOceanBackground($("dots-background"));
      ocean.setPaused(paused);
    } catch (error) {
      console.warn("鱼群背景未启动：", error);
    }
  }

  function renderVersion() {
    const version = String(C.VERSION || "dev").toUpperCase();
    $("version-badge").textContent = version;
    document.title = `工程心海 · ${version}`;
  }

  function closeDrawer() {
    drawer.hidden = true;
    scrim.hidden = true;
    drawer.replaceChildren();
  }

  function openDrawer({ kicker, title, content, after }) {
    drawer.innerHTML = `
      <div class="drawer-head">
        <div>
          <div class="drawer-kicker">${kicker}</div>
          <h3 id="drawer-title">${title}</h3>
        </div>
        <button class="close" type="button" aria-label="关闭">
          ${icon('<path d="m6 6 12 12M18 6 6 18"/>')}
        </button>
      </div>
      ${content}
    `;
    drawer.hidden = false;
    scrim.hidden = false;
    after?.();
    drawer.querySelector(".close")?.focus();
  }

  function openCourse() {
    const rows = course.map(([week, title, note]) => `
      <li>
        <button type="button" data-week="${week}">
          <span class="w">${week}</span>
          <span><b>${title}</b><small>${note}</small></span>
        </button>
      </li>`).join("");
    openDrawer({
      kicker: "COURSE MAP",
      title: "课程航线",
      content: `<ul class="week-list">${rows}</ul>`
    });
  }

  function openKnowledgeCard(week) {
    const card = (window.KNOWLEDGE_CARDS || []).find((item) => item.id === week);
    if (!card) {
      openDrawer({
        kicker: week,
        title: "课程知识卡",
        content: '<p class="note-body">这张知识卡暂未加载。</p>'
      });
      return;
    }
    openDrawer({
      kicker: `${card.id} / COURSE NOTE`,
      title: card.title,
      content: '<p class="note-body"></p><div class="note-source"></div>',
      after() {
        drawer.querySelector(".note-body").textContent = cleanCardBody(card.body);
        drawer.querySelector(".note-source").textContent = card.source;
      }
    });
  }

  function openSource(sourceId) {
    const source = state.sources.get(sourceId);
    if (!source) return;
    openDrawer({
      kicker: `${source.id} / COURSE SOURCE`,
      title: source.title,
      content: '<p class="note-body"></p><div class="note-source"></div>',
      after() {
        drawer.querySelector(".note-body").textContent = cleanCardBody(source.body);
        drawer.querySelector(".note-source").textContent = source.source;
      }
    });
  }

  function cleanCardBody(body) {
    return String(body || "")
      .replace(/^##[^\n]*\n?/, "")
      .replace(/^## /gm, "")
      .replace(/^- /gm, "• ")
      .trim();
  }

  function autoGrow(textarea) {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  }

  function updateCount(textarea, target) {
    const count = textarea.value.length;
    target.textContent = count ? `${count} / 8000` : "";
  }

  function setComposerEnabled(enabled) {
    heroInput.disabled = !enabled;
    chatInput.disabled = !enabled;
    for (const form of [heroForm, chatForm]) {
      const button = form.querySelector(".send");
      button.disabled = !enabled || state.busy;
    }
  }

  function saveState() {
    try {
      const sources = [...state.sources.values()];
      localStorage.setItem(storageKey, JSON.stringify({
        messages: state.messages.slice(-30),
        sources,
        session: state.session
      }));
    } catch (error) {
      console.warn("无法保存本地对话：", error);
    }
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || !Array.isArray(saved.messages)) return;
      state.messages = saved.messages.filter((message) => (
        ["user", "assistant"].includes(message.role) && typeof message.content === "string"
      )).slice(-30);
      state.session = saved.session || window.newSession();
      for (const source of saved.sources || []) {
        if (source?.id) state.sources.set(source.id, source);
      }
      if (state.messages.at(-1)?.role === "user") {
        state.error = "上次请求未完成，可以重试刚才的问题。";
      }
    } catch (error) {
      console.warn("无法恢复本地对话：", error);
    }
  }

  function messageNode(message) {
    const node = document.createElement("article");
    node.className = `message ${message.role}`;
    const label = document.createElement("div");
    label.className = "label";
    label.textContent = message.role === "user" ? "YOU" : "ENGPSY ASSISTANT";
    node.append(label);

    if (message.role === "user") {
      const text = document.createElement("p");
      text.textContent = message.content;
      node.append(text);
      return node;
    }

    const answer = document.createElement("div");
    answer.className = "answer glass";
    const reply = document.createElement("div");
    reply.className = "reply";
    reply.innerHTML = window.renderReply(message.content);
    answer.append(reply);

    const sourceIds = Array.isArray(message.sources) ? message.sources : [];
    if (sourceIds.length) {
      const sources = document.createElement("div");
      sources.className = "sources";
      for (const sourceId of sourceIds) {
        const source = state.sources.get(sourceId);
        if (!source) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.source = source.id;
        button.textContent = `${source.id} · ${source.title}`;
        sources.append(button);
      }
      if (sources.childElementCount) answer.append(sources);
    }

    if (message.meta) {
      const meta = document.createElement("div");
      meta.className = "answer-meta";
      meta.textContent = message.meta;
      answer.append(meta);
    }
    node.append(answer);
    return node;
  }

  function pendingNode() {
    const node = document.createElement("article");
    node.className = "message assistant";
    node.innerHTML = `
      <div class="label">ENGPSY ASSISTANT</div>
      <div class="pending">
        <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
        正在检索课程卡片并组织回答
      </div>
    `;
    return node;
  }

  function errorNode() {
    if (!state.error) return null;
    const node = document.createElement("article");
    node.className = "message assistant";
    node.innerHTML = `
      <div class="label">REQUEST ERROR</div>
      <div class="error-box">
        <b>这次没有得到回答</b>
        <p></p>
        <button type="button" data-retry>重试刚才的问题</button>
      </div>
    `;
    node.querySelector("p").textContent = state.error;
    return node;
  }

  function renderMessages() {
    messagesElement.replaceChildren();
    for (const message of state.messages) {
      messagesElement.append(messageNode(message));
    }
    if (state.busy) messagesElement.append(pendingNode());
    const error = errorNode();
    if (error) messagesElement.append(error);
    setComposerEnabled(canChat);
  }

  function showChat() {
    hero.hidden = true;
    chat.hidden = false;
    chatForm.hidden = false;
    renderMessages();
  }

  function showHero() {
    chat.hidden = true;
    chatForm.hidden = true;
    hero.hidden = false;
    renderMessages();
    autoGrow(heroInput);
    heroInput.focus();
  }

  function addAssistant(content, sources, latency) {
    const sourceIds = [];
    for (const source of sources || []) {
      if (!source?.id) continue;
      state.sources.set(source.id, source);
      sourceIds.push(source.id);
    }
    const quota = state.lastQuota;
    const parts = [];
    if (Number.isFinite(latency)) parts.push(`用时 ${(latency / 1000).toFixed(1)} 秒`);
    if (quota?.calls_left != null) parts.push(`今天还可提问 ${quota.calls_left} 次`);
    if (demoMode) parts.push("视觉预览回答");
    state.messages.push({
      role: "assistant",
      content,
      sources: sourceIds,
      meta: parts.join(" · ")
    });
  }

  async function requestAnswer() {
    if (state.busy || !canChat) return;
    const last = state.messages[state.messages.length - 1];
    if (!last || last.role !== "user") return;
    state.busy = true;
    state.error = null;
    renderMessages();
    announce("正在等待课程智能体回答");

    try {
      let response;
      if (demoMode) {
        await new Promise((resolve) => window.setTimeout(resolve, 650));
        response = {
          reply: demoAnswer,
          sources: window.getRelevantSources(last.content),
          latency_ms: 650,
          quota: { calls_left: 199, tokens_left: 599000 }
        };
      } else {
        const requestMessages = state.messages
          .filter((message) => message.role === "user" || message.role === "assistant")
          .map(({ role, content }) => ({ role, content }));
        response = await window.askAgent(requestMessages, { session: state.session });
      }
      state.lastQuota = response.quota;
      addAssistant(response.reply, response.sources, response.latency_ms);
      saveState();
      announce("回答已生成");
    } catch (error) {
      state.error = error.message || "未知错误";
      announce("请求失败，可以重试");
    } finally {
      state.busy = false;
      renderMessages();
      chatInput.focus();
    }
  }

  async function submitQuestion(text) {
    const question = String(text || "").trim();
    if (!question || state.busy) return;
    if (!canChat) {
      $("setup-note").hidden = false;
      announce("请先在 config.js 中填写课程项目码");
      return;
    }
    if (state.error && state.messages.at(-1)?.role === "user") {
      state.messages.pop();
    }
    state.error = null;
    heroInput.value = "";
    chatInput.value = "";
    updateCount(heroInput, heroCount);
    updateCount(chatInput, chatCount);
    state.messages.push({ role: "user", content: question, sources: [] });
    showChat();
    saveState();
    await requestAnswer();
  }

  function retryLast() {
    if (state.busy || !state.messages.length) return;
    if (state.messages.at(-1)?.role !== "user") return;
    state.error = null;
    requestAnswer();
  }

  function resetChat() {
    if (state.messages.length && !window.confirm("清空当前对话并开始新对话？")) return;
    state.messages = [];
    state.sources.clear();
    state.session = window.newSession();
    state.busy = false;
    state.error = null;
    state.lastQuota = null;
    localStorage.removeItem(storageKey);
    closeDrawer();
    showHero();
    announce("已开始新对话");
  }

  function handleSubmit(event, input) {
    event.preventDefault();
    submitQuestion(input.value);
  }

  function handleKey(event, form) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    form.requestSubmit();
  }

  function bindTextarea(textarea, count, form) {
    textarea.addEventListener("input", () => {
      updateCount(textarea, count);
      autoGrow(textarea);
    });
    textarea.addEventListener("keydown", (event) => handleKey(event, form));
  }

  function setupMotion() {
    const button = $("motion-button");
    const motionIcon = $("motion-icon");
    function render() {
      const label = paused ? "继续鱼群动画" : "暂停鱼群动画";
      button.setAttribute("aria-label", label);
      button.title = label;
      motionIcon.innerHTML = paused
        ? '<path d="m8 5 11 7-11 7Z"/>'
        : '<path d="M9 6v12M15 6v12"/>';
    }
    button.addEventListener("click", () => {
      paused = !paused;
      ocean?.setPaused(paused);
      render();
    });
    reducedMotion.addEventListener("change", () => {
      paused = reducedMotion.matches;
      ocean?.setPaused(paused);
      render();
    });
    render();
  }

  function bindEvents() {
    heroForm.addEventListener("submit", (event) => handleSubmit(event, heroInput));
    chatForm.addEventListener("submit", (event) => handleSubmit(event, chatInput));
    bindTextarea(heroInput, heroCount, heroForm);
    bindTextarea(chatInput, chatCount, chatForm);
    $("new-button").addEventListener("click", resetChat);
    $("course-button").addEventListener("click", openCourse);
    scrim.addEventListener("click", closeDrawer);
    drawer.addEventListener("click", (event) => {
      if (event.target.closest(".close")) return closeDrawer();
      const week = event.target.closest("[data-week]");
      if (week) openKnowledgeCard(week.dataset.week);
    });
    messagesElement.addEventListener("click", (event) => {
      const source = event.target.closest("[data-source]");
      if (source) return openSource(source.dataset.source);
      if (event.target.closest("[data-retry]")) retryLast();
    });
    document.querySelectorAll("[data-question]").forEach((button) => {
      button.addEventListener("click", () => submitQuestion(button.dataset.question));
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !drawer.hidden) closeDrawer();
    });
    window.addEventListener("pagehide", () => ocean?.destroy(), { once: true });
  }

  function init() {
    renderVersion();
    $("setup-note").hidden = canChat;
    setupOcean();
    setupMotion();
    bindEvents();
    setComposerEnabled(canChat);
    loadState();
    if (state.messages.length) showChat(); else showHero();
  }

  init();
})();
