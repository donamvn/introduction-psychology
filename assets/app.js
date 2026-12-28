(function () {
  const STORAGE_DONE_KEY = "yale_psych_completed_v1";
  const STORAGE_THEME_KEY = "yale_psych_theme_v1";

  const state = {
    course: null,
    glossary: [],
    driveManifest: null,
    activeSlug: null,
    activeLesson: null,
    completed: new Set(JSON.parse(localStorage.getItem(STORAGE_DONE_KEY) || "[]")),
    readingMode: "bilingual", // bilingual | vi | en
    subMode: "bilingual",     // bilingual | en | vi
    glossaryModule: "all",
    glossaryQuery: "",
    sidebarQuery: "",
    sidebarCollapsedMods: new Set(),
    tocFilter: "all",         // all | ready | video | reading
    tocQuery: "",
    tocCollapsedMods: new Set(),
    tocExpandedLessons: new Set(),
    lessonCache: new Map(),
    cues: [],
    activeCueIndex: -1,
  };

  let activeScrollHandler = null;
  let activeResizeHandler = null;

  // Elements
  const el = {
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    menuToggle: document.getElementById("menuToggle"),
    themeToggle: document.getElementById("themeToggle"),
    moduleList: document.getElementById("moduleList"),
    sidebarSearch: document.getElementById("sidebarSearch"),
    sidebarReadyText: document.getElementById("sidebarReadyText"),
    sidebarToggleAll: document.getElementById("sidebarToggleAll"),
    progressText: document.getElementById("progressText"),
    progressFill: document.getElementById("progressFill"),
    lessonContainer: document.getElementById("lessonContainer"),
    tocViewContent: document.getElementById("tocViewContent"),
    glossaryCountBadge: document.getElementById("glossaryCountBadge"),
    glossarySearch: document.getElementById("glossarySearch"),
    glossaryFilters: document.getElementById("glossaryModuleFilters"),
    glossaryGrid: document.getElementById("glossaryGrid"),
    workflowContent: document.getElementById("workflowContent"),
    popover: document.getElementById("glossaryPopover"),
    popTermEn: document.getElementById("popTermEn"),
    popTermVi: document.getElementById("popTermVi"),
    popDef: document.getElementById("popDef"),
    popExample: document.getElementById("popExample"),
    popMeta: document.getElementById("popMeta"),
    popClose: document.getElementById("popClose"),
    lightbox: document.getElementById("lightbox"),
    lightboxImg: document.getElementById("lightboxImg"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    lightboxClose: document.getElementById("lightboxClose"),
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_THEME_KEY, theme);
    el.themeToggle.textContent = theme === "dark" ? "☀️" : "🌙";
  }

  function clearScrollSpy() {
    if (activeScrollHandler) {
      window.removeEventListener("scroll", activeScrollHandler);
      activeScrollHandler = null;
    }
    if (activeResizeHandler) {
      window.removeEventListener("resize", activeResizeHandler);
      activeResizeHandler = null;
    }
  }

  function switchView(viewName, updateHash = true) {
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewName);
    });
    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });
    if (viewName === "toc") {
      clearScrollSpy();
      renderCourseToc();
      if (updateHash) history.replaceState(null, "", "#toc");
    } else if (viewName === "lessons") {
      if (updateHash && state.activeSlug) {
        history.replaceState(null, "", `#lesson=${encodeURIComponent(state.activeSlug)}`);
      }
      if (state.activeLesson) {
        attachLessonScrollSpy();
      }
    } else {
      clearScrollSpy();
    }
    closeSidebarMobile();
  }

  function closeSidebarMobile() {
    el.sidebar.classList.remove("open");
    el.backdrop.classList.add("hidden");
  }

  function flattenCourseItems() {
    if (!state.course) return [];
    const list = [];
    for (const mod of state.course.modules) {
      mod.items.forEach((item, idx) => {
        list.push({
          mod,
          item,
          code: `${mod.number}.${idx + 1}`,
        });
      });
    }
    return list;
  }

  function saveCompleted() {
    localStorage.setItem(STORAGE_DONE_KEY, JSON.stringify([...state.completed]));
    updateProgress();
    // Sync checkboxes across sidebar & TOC view
    document.querySelectorAll("input[data-check]").forEach((chk) => {
      chk.checked = state.completed.has(chk.dataset.check);
    });
    if (document.getElementById("view-toc")?.classList.contains("active")) {
      renderCourseToc();
    }
  }

  function updateProgress() {
    if (!state.course) return;
    let total = 0;
    let ready = 0;
    let done = 0;
    for (const mod of state.course.modules) {
      for (const item of mod.items) {
        total++;
        if (item.status === "ready") ready++;
        if (state.completed.has(item.slug)) done++;
      }
    }
    const pct = total ? Math.round((done / total) * 100) : 0;
    el.progressText.textContent = `${done} / ${total} bài (${pct}%)`;
    el.progressFill.style.width = `${pct}%`;
    if (el.sidebarReadyText) {
      el.sidebarReadyText.textContent = `${ready}/${total} sẵn sàng`;
    }
  }

  function updateSidebarToggleLabel() {
    if (!el.sidebarToggleAll || !state.course) return;
    const allCollapsed = state.course.modules.every((m) => state.sidebarCollapsedMods.has(m.id));
    el.sidebarToggleAll.textContent = allCollapsed ? "Mở tất cả" : "Thu gọn tất cả";
  }

  function kindLabel(kind) {
    switch (kind) {
      case "video": return "▶ Video";
      case "audio": return "🎧 Audio";
      case "practice": return "✏️ Bài tập";
      default: return "📄 Reading";
    }
  }

  async function fetchLessonCached(item) {
    if (!item?.lesson_file) return null;
    if (state.lessonCache.has(item.slug)) {
      return state.lessonCache.get(item.slug);
    }
    const res = await fetch(item.lesson_file);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.lessonCache.set(item.slug, data);
    return data;
  }

  function renderSidebar() {
    if (!state.course) return;
    const q = state.sidebarQuery.trim().toLowerCase();
    const html = state.course.modules.map((mod) => {
      const indexedItems = mod.items.map((it, idx) => ({
        item: it,
        code: `${mod.number}.${idx + 1}`,
      }));
      const filteredItems = indexedItems.filter(({ item: it }) => {
        if (!q) return true;
        return (
          (it.title_vi || "").toLowerCase().includes(q) ||
          (it.title_en || "").toLowerCase().includes(q) ||
          (it.group_vi || "").toLowerCase().includes(q)
        );
      });
      if (q && filteredItems.length === 0) return "";

      const modReady = mod.items.filter((i) => i.status === "ready").length;
      let lastGroup = null;
      const itemsHtml = filteredItems.map(({ item: it, code }) => {
        const groupBar = it.group_vi && it.group_vi !== lastGroup
          ? `<div class="sidebar-group-heading">${escapeHtml(it.group_vi)}</div>`
          : "";
        lastGroup = it.group_vi || lastGroup;
        const isActive = state.activeSlug === it.slug;
        const isDone = state.completed.has(it.slug);
        const isReady = it.status === "ready";
        return `
          ${groupBar}
          <div class="lesson-item ${isActive ? "active" : ""}" data-slug="${escapeHtml(it.slug)}">
            <input type="checkbox" class="lesson-check" data-check="${escapeHtml(it.slug)}" ${isDone ? "checked" : ""} title="Đánh dấu đã học" />
            <div class="lesson-meta">
              <div class="lesson-title-vi"><span class="lesson-num">${code}</span>${escapeHtml(it.title_vi || it.title_en)}</div>
              <div class="lesson-title-en">${escapeHtml(it.title_en)}</div>
              <div class="lesson-badges">
                <span class="badge kind-${escapeHtml(it.kind)}">${kindLabel(it.kind)}</span>
                ${it.duration ? `<span class="badge">${escapeHtml(it.duration)}</span>` : ""}
                <span class="badge ${isReady ? "ready" : ""}">${isReady ? "Sẵn sàng" : "Chưa tải"}</span>
              </div>
            </div>
          </div>
        `;
      }).join("");

      const isCollapsed = !q && state.sidebarCollapsedMods.has(mod.id);
      return `
        <div class="module-group ${isCollapsed ? "collapsed" : ""}" data-mod="${escapeHtml(mod.id)}">
          <button class="module-toggle" type="button">
            <div>
              <span class="mod-title">Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
              <span class="mod-sub">${escapeHtml(mod.title_en)} • ${modReady}/${mod.items.length} sẵn sàng</span>
            </div>
            <span class="mod-caret">${isCollapsed ? "▸" : "▾"}</span>
          </button>
          <div class="module-items">${itemsHtml}</div>
        </div>
      `;
    }).join("");

    el.moduleList.innerHTML = html || `<div class="loading-box">Không tìm thấy bài học phù hợp.</div>`;
    updateSidebarToggleLabel();

    el.moduleList.querySelectorAll(".module-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grp = btn.closest(".module-group");
        const mid = grp.dataset.mod;
        if (grp.classList.toggle("collapsed")) {
          state.sidebarCollapsedMods.add(mid);
          btn.querySelector(".mod-caret").textContent = "▸";
        } else {
          state.sidebarCollapsedMods.delete(mid);
          btn.querySelector(".mod-caret").textContent = "▾";
        }
        updateSidebarToggleLabel();
      });
    });

    el.moduleList.querySelectorAll(".lesson-check").forEach((chk) => {
      chk.addEventListener("click", (e) => {
        e.stopPropagation();
        const slug = chk.dataset.check;
        if (chk.checked) state.completed.add(slug);
        else state.completed.delete(slug);
        saveCompleted();
      });
    });

    el.moduleList.querySelectorAll(".lesson-item").forEach((row) => {
      row.addEventListener("click", () => {
        selectLesson(row.dataset.slug);
        switchView("lessons");
      });
    });
  }

  function findItemBySlug(slug) {
    if (!state.course) return null;
    for (const mod of state.course.modules) {
      for (let i = 0; i < mod.items.length; i++) {
        const item = mod.items[i];
        if (item.slug === slug) return { mod, item, code: `${mod.number}.${i + 1}` };
      }
    }
    return null;
  }

  function highlightGlossaryText(text) {
    let out = escapeHtml(text);
    if (!state.glossary.length || !text) return out;
    const terms = [...state.glossary].sort((a, b) => b.term_en.length - a.term_en.length);
    const replacements = [];
    for (const t of terms) {
      const cleanEn = t.term_en.replace(/\s*\([^)]*\)/g, "").trim();
      if (cleanEn.length < 4) continue;
      const escapedPattern = cleanEn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`\\b(${escapedPattern})\\b`, "i");
      const m = out.match(rx);
      if (m) {
        const token = `__GLOSS_${replacements.length}__`;
        replacements.push(`<span class="glossary-chip" data-gid="${escapeHtml(t.id)}">${m[1]}</span>`);
        out = out.replace(rx, token);
      }
    }
    replacements.forEach((html, i) => {
      out = out.replace(`__GLOSS_${i}__`, html);
    });
    return out;
  }

  function showGlossaryPopover(gid) {
    const term = state.glossary.find((t) => t.id === gid);
    if (!term) return;
    el.popTermEn.textContent = term.term_en;
    el.popTermVi.textContent = term.term_vi;
    el.popDef.textContent = term.definition_vi;
    el.popExample.textContent = term.example_vi ? `Ví dụ: ${term.example_vi}` : "";
    el.popMeta.textContent = `${term.module.toUpperCase()} • ${term.category}`;
    el.popover.classList.remove("hidden");
  }

  // VTT parser supporting MM:SS.mmm and HH:MM:SS.mmm
  function parseTimestampMs(ts) {
    const parts = ts.trim().replace(",", ".").split(":");
    let h = 0, m = 0, s = 0;
    if (parts.length === 3) {
      h = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      s = parseFloat(parts[2]);
    } else if (parts.length === 2) {
      m = parseInt(parts[0], 10);
      s = parseFloat(parts[1]);
    }
    return Math.round(((h * 3600) + (m * 60) + s) * 1000);
  }

  function formatTimeShort(ms) {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function parseVtt(raw) {
    if (!raw) return [];
    const blocks = raw.replace(/\r\n/g, "\n").split(/\n{2,}/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.trim().split("\n");
      const timeIdx = lines.findIndex((l) => l.includes("-->"));
      if (timeIdx === -1) continue;
      const [startStr, endStr] = lines[timeIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
      const text = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      if (!text) continue;
      cues.push({
        startMs: parseTimestampMs(startStr),
        endMs: parseTimestampMs(endStr),
        text,
      });
    }
    return cues;
  }

  function buildLessonPagerHtml(slug) {
    const flat = flattenCourseItems();
    const idx = flat.findIndex((x) => x.item.slug === slug);
    if (idx === -1) return "";
    const prev = idx > 0 ? flat[idx - 1] : null;
    const next = idx < flat.length - 1 ? flat[idx + 1] : null;

    const prevCard = prev
      ? `<button type="button" class="pager-card prev" data-nav-slug="${escapeHtml(prev.item.slug)}">
           <span class="pager-label">← Bài trước • ${prev.code}</span>
           <span class="pager-title">${escapeHtml(prev.item.title_vi || prev.item.title_en)}</span>
           <span class="pager-sub">${escapeHtml(prev.item.title_en)}</span>
         </button>`
      : `<div class="pager-card empty"></div>`;

    const nextCard = next
      ? `<button type="button" class="pager-card next" data-nav-slug="${escapeHtml(next.item.slug)}">
           <span class="pager-label">Bài tiếp theo • ${next.code} →</span>
           <span class="pager-title">${escapeHtml(next.item.title_vi || next.item.title_en)}</span>
           <span class="pager-sub">${escapeHtml(next.item.title_en)}</span>
         </button>`
      : `<div class="pager-card empty"></div>`;

    return `<nav class="lesson-pager" aria-label="Điều hướng bài trước và bài sau">${prevCard}${nextCard}</nav>`;
  }

  function bindPagerLinks(root) {
    root.querySelectorAll("[data-nav-slug]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectLesson(btn.dataset.navSlug);
        switchView("lessons");
      });
    });
  }

  function scrollToSectionId(targetId) {
    const node = document.getElementById(targetId);
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function selectLesson(slug, targetSecId = null) {
    clearScrollSpy();
    state.activeSlug = slug;
    window.location.hash = `lesson=${encodeURIComponent(slug)}`;
    const found = findItemBySlug(slug);
    if (found) {
      state.sidebarCollapsedMods.delete(found.mod.id);
    }
    renderSidebar();
    if (!found) return;
    const { mod, item, code } = found;

    if (!item.lesson_file || item.status !== "ready") {
      state.activeLesson = null;
      renderPlannedLesson(mod, item, code);
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    el.lessonContainer.innerHTML = `<div class="loading-box">Đang tải nội dung bài học...</div>`;
    try {
      const lesson = await fetchLessonCached(item);
      state.activeLesson = lesson;
      await renderLesson(mod, item, lesson, code);
      if (targetSecId) {
        requestAnimationFrame(() => {
          setTimeout(() => scrollToSectionId(targetSecId), 60);
        });
      } else {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    } catch (err) {
      el.lessonContainer.innerHTML = `<div class="card"><h2>Chưa thể tải bài học</h2><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  function renderPlannedLesson(mod, item, code) {
    const modDriveUrl = mod.drive_folder_id
      ? `https://drive.google.com/drive/folders/${mod.drive_folder_id}`
      : state.course.drive_folder_url;

    el.lessonContainer.innerHTML = `
      <div class="lesson-hero">
        <div class="lesson-eyebrow">
          <span>Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
          <span>•</span>
          <span>Bài ${escapeHtml(code)}</span>
          <span>•</span>
          <span>${kindLabel(item.kind)}</span>
          <span class="badge">Chưa tải dữ liệu</span>
        </div>
        <h1>${escapeHtml(item.title_vi || item.title_en)}</h1>
        <p class="en-sub">${escapeHtml(item.title_en)}</p>
        <p class="lesson-summary">${escapeHtml(mod.description_vi || "")}</p>
      </div>

      <div class="card">
        <h2>Sẵn sàng xử lý khi bạn học tới bài này</h2>
        <p>Theo lộ trình <strong>vừa học vừa xử lý cuốn chiếu</strong>, bài này hiện đang ở trạng thái chờ. Khi bạn mở bài trên Coursera:</p>
        <ol>
          <li><strong>Cách nhanh (dùng Rust Course Studio + Extension)</strong>: Mở trang bài học trên trình duyệt → bấm <em>Tải bản gốc chất lượng cao</em> hoặc <em>Dịch nhanh Reading / Gợi ý khung bài tập</em> → chạy lệnh lồng tiếng &amp; đẩy cập nhật lên repo <code>introduction-psychology</code>.</li>
          <li><strong>Cách qua Cloud Antigravity</strong>: Tải video <code>.mp4</code> + phụ đề <code>.vtt</code> (hoặc văn bản bài đọc) vào thư mục Drive của Module ${mod.number} hoặc <code>00_Inbox_Upload</code> rồi nhắn Antigravity xử lý.</li>
        </ol>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
          <a class="btn-primary" href="${escapeHtml(modDriveUrl)}" target="_blank" rel="noopener">📂 Mở thư mục Module ${mod.number} trên Google Drive</a>
          <button class="btn-outline" id="btnGoToc" type="button">📑 Xem mục lục toàn khóa</button>
          <button class="btn-outline" id="btnGoWorkflow" type="button">⚙️ Xem hướng dẫn quy trình</button>
        </div>
      </div>

      ${buildLessonPagerHtml(item.slug)}
    `;
    document.getElementById("btnGoToc")?.addEventListener("click", () => switchView("toc"));
    document.getElementById("btnGoWorkflow")?.addEventListener("click", () => switchView("workflow"));
    bindPagerLinks(el.lessonContainer);
  }

  function buildLessonTocEntries(lesson, hasMatchedGlossary) {
    const entries = [];
    if (lesson.key_takeaways_vi && lesson.key_takeaways_vi.length) {
      entries.push({ id: "sec-takeaways", label: "💡 Điểm cốt lõi cần nhớ", level: 1 });
    }
    const driveId = lesson.drive_file_id;
    const driveUrl = lesson.drive_video_url || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null);
    if (driveId || driveUrl) {
      entries.push({ id: "sec-video", label: "🎬 Video lồng tiếng (Drive)", level: 1 });
    }
    if (lesson.audio_vi_path) {
      entries.push({ id: "sec-audio", label: "🎧 Nghe Audio lồng tiếng", level: 1 });
    }
    if (lesson.illustrations && lesson.illustrations.length) {
      entries.push({ id: "sec-illustrations", label: "🖼️ Sơ đồ & Minh họa", level: 1 });
    }
    if (lesson.study_guide) {
      entries.push({ id: "sec-study-guide", label: "✏️ Khung trả lời bài tập", level: 1 });
    }
    if (lesson.sections && lesson.sections.length) {
      entries.push({ id: "sec-reading", label: "📄 Nội dung bài học", level: 1 });
      lesson.sections.forEach((sec, idx) => {
        entries.push({
          id: `sec-part-${idx}`,
          label: sec.heading_vi || sec.heading_en || `Mục ${idx + 1}`,
          level: 2,
        });
      });
    }
    if (hasMatchedGlossary) {
      entries.push({ id: "sec-glossary", label: "🔑 Thuật ngữ trong bài", level: 1 });
    }
    if (lesson.citation_apa) {
      entries.push({ id: "sec-citation", label: "📚 Trích dẫn nguồn (APA)", level: 1 });
    }
    return entries;
  }

  function renderTocButtonsHtml(entries) {
    return entries.map((e) => `
      <button type="button" class="toc-jump lvl-${e.level}" data-toc-target="${escapeHtml(e.id)}">${escapeHtml(e.label)}</button>
    `).join("");
  }

  function attachLessonScrollSpy() {
    clearScrollSpy();
    const aside = document.getElementById("lessonTocAside");
    const jumps = Array.from(el.lessonContainer.querySelectorAll(".toc-jump[data-toc-target]"));
    if (!jumps.length) return;

    const targetIds = [...new Set(jumps.map((b) => b.dataset.tocTarget))];
    const pctEl = document.getElementById("tocReadPct");
    const fillEl = document.getElementById("tocReadFill");

    let ticking = false;
    function updateSpy() {
      ticking = false;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(0, Math.round((scrollTop / docHeight) * 100)));
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (fillEl) fillEl.style.width = `${pct}%`;

      let currentId = targetIds[0];
      const offset = 128;
      for (const id of targetIds) {
        const node = document.getElementById(id);
        if (!node) continue;
        if (node.getBoundingClientRect().top <= offset) {
          currentId = id;
        }
      }
      jumps.forEach((btn) => {
        const active = btn.dataset.tocTarget === currentId;
        btn.classList.toggle("active", active);
        if (active && aside && btn.closest("#lessonTocAside")) {
          const btnRect = btn.getBoundingClientRect();
          const asideRect = aside.getBoundingClientRect();
          if (btnRect.top < asideRect.top + 40 || btnRect.bottom > asideRect.bottom - 40) {
            btn.scrollIntoView({ block: "nearest" });
          }
        }
      });
    }

    activeScrollHandler = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateSpy);
      }
    };
    activeResizeHandler = activeScrollHandler;
    window.addEventListener("scroll", activeScrollHandler, { passive: true });
    window.addEventListener("resize", activeResizeHandler, { passive: true });
    updateSpy();
  }

  async function renderLesson(mod, item, lesson, code) {
    const driveId = lesson.drive_file_id || item.drive_file_id;
    const driveUrl = lesson.drive_video_url || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null);
    const matchedGlossary = (lesson.glossary_ids || [])
      .map((id) => state.glossary.find((g) => g.id === id))
      .filter(Boolean);

    const tocEntries = buildLessonTocEntries(
      { ...lesson, drive_file_id: driveId, drive_video_url: driveUrl },
      matchedGlossary.length > 0
    );
    const tocButtonsHtml = renderTocButtonsHtml(tocEntries);
    const isLongReading = (lesson.sections || []).length >= 4;

    let mainHtml = `
      <div class="lesson-hero">
        <div class="lesson-eyebrow">
          <span>Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
          <span>•</span>
          <span>Bài ${escapeHtml(code)}</span>
          <span>•</span>
          <span>${kindLabel(lesson.kind || item.kind)}</span>
          ${item.duration ? `<span class="badge">${escapeHtml(item.duration)}</span>` : ""}
          <span class="badge ready">Sẵn sàng</span>
        </div>
        <h1>${escapeHtml(lesson.title_vi || item.title_vi)}</h1>
        <p class="en-sub">${escapeHtml(lesson.title_en || item.title_en)}</p>
        ${lesson.summary_vi ? `<p class="lesson-summary">${escapeHtml(lesson.summary_vi)}</p>` : ""}
        ${(lesson.authors || lesson.source_url || lesson.license) ? `
          <div class="lesson-source-bar">
            ${lesson.authors ? `<span>✍️ <strong>Tác giả gốc:</strong> ${escapeHtml(lesson.authors)}</span>` : ""}
            ${lesson.license ? `<span class="badge">${escapeHtml(lesson.license)}</span>` : ""}
            ${lesson.source_url ? `<a class="source-link" href="${escapeHtml(lesson.source_url)}" target="_blank" rel="noopener">Mở bài gốc Noba Project ↗</a>` : ""}
          </div>
        ` : ""}
      </div>
    `;

    // Inline collapsible TOC for < 1280px viewports
    if (tocEntries.length >= 2) {
      mainHtml += `
        <details class="inline-toc-card" ${isLongReading ? "open" : ""}>
          <summary>
            <span>📑 Mục lục bài học (${tocEntries.length} mục)</span>
            <span>▾</span>
          </summary>
          <div class="inline-toc-body">${tocButtonsHtml}</div>
        </details>
      `;
    }

    // Key Takeaways
    if (lesson.key_takeaways_vi && lesson.key_takeaways_vi.length) {
      mainHtml += `
        <div id="sec-takeaways" class="card">
          <h2>💡 Điểm cốt lõi cần nhớ</h2>
          <ul class="takeaways-list">
            ${lesson.key_takeaways_vi.map((k) => `<li>${highlightGlossaryText(k)}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    // Drive Dubbed Video Player (MP4 + burned-in EN subs)
    if (driveId || driveUrl) {
      mainHtml += `
        <div id="sec-video" class="card">
          <div class="toolbar-row">
            <h2 style="margin:0;">🎬 Video bài giảng lồng tiếng Việt + Phụ đề tiếng Anh</h2>
            ${driveUrl ? `<a class="btn-primary" href="${escapeHtml(driveUrl)}" target="_blank" rel="noopener">Mở / Tải từ Google Drive ↗</a>` : ""}
          </div>
          <p class="subtitle">Bản MP4 đầy đủ (giọng ElevenLabs v4 Nam + phụ đề tiếng Anh gắn cứng) được lưu trên Google Drive để học offline và xem lâu dài.</p>
          ${driveId ? `
            <div class="drive-frame-wrap">
              <iframe src="https://drive.google.com/file/d/${escapeHtml(driveId)}/preview" allow="autoplay" allowfullscreen></iframe>
            </div>
          ` : ""}
        </div>
      `;
    }

    // Audio + Synced Subtitles Player
    if (lesson.audio_vi_path) {
      const hasSubs = Boolean(lesson.subtitle_en_vtt || lesson.subtitle_vi_vtt);
      mainHtml += `
        <div id="sec-audio" class="audio-panel">
          <div class="toolbar-row">
            <h2 style="margin:0;color:var(--yale);">🎧 ${hasSubs ? "Trình nghe Audio lồng tiếng Việt &amp; Phụ đề đồng bộ" : "Trình nghe Audio lồng tiếng Việt"}</h2>
            ${hasSubs ? `
              <div class="segmented" id="subModeSwitch">
                <button class="seg-btn ${state.subMode === "bilingual" ? "active" : ""}" data-sub="bilingual">Song ngữ</button>
                <button class="seg-btn ${state.subMode === "en" ? "active" : ""}" data-sub="en">English</button>
                <button class="seg-btn ${state.subMode === "vi" ? "active" : ""}" data-sub="vi">Tiếng Việt</button>
              </div>
            ` : ""}
          </div>
          <div class="audio-controls-bar" style="${hasSubs ? "" : "margin-bottom:0;"}">
            <audio id="lessonAudio" controls preload="metadata" src="${escapeHtml(lesson.audio_vi_path)}"></audio>
            <div class="segmented" id="speedSwitch">
              <button class="seg-btn" data-rate="0.85">0.85x</button>
              <button class="seg-btn active" data-rate="1">1.0x</button>
              <button class="seg-btn" data-rate="1.25">1.25x</button>
              <button class="seg-btn" data-rate="1.5">1.5x</button>
            </div>
          </div>
          ${hasSubs ? `
            <div id="cueList" class="cue-list">
              <div class="loading-box">Đang nạp phụ đề đồng bộ...</div>
            </div>
          ` : ""}
        </div>
      `;
    }

    // Localized Illustrations
    if (lesson.illustrations && lesson.illustrations.length) {
      mainHtml += `
        <div id="sec-illustrations" class="card">
          <h2>🖼️ Sơ đồ &amp; Hình minh họa Việt hóa</h2>
          <div class="illustration-grid">
            ${lesson.illustrations.map((img) => `
              <figure class="figure-card" data-src="${escapeHtml(img.src)}" data-cap="${escapeHtml(img.caption_vi || "")}">
                <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt_vi || img.caption_vi || "")}" loading="lazy" />
                ${img.caption_vi ? `<figcaption>${escapeHtml(img.caption_vi)}</figcaption>` : ""}
              </figure>
            `).join("")}
          </div>
        </div>
      `;
    }

    // Study Guide (for practice / assignments)
    if (lesson.study_guide) {
      const sg = lesson.study_guide;
      mainHtml += `
        <div id="sec-study-guide" class="card">
          <h2>✏️ Khung gợi ý cấu trúc trả lời bài tập</h2>
          ${sg.prompt_vi ? `<p><strong>Đề bài tóm tắt:</strong> ${escapeHtml(sg.prompt_vi)}</p>` : ""}
          ${sg.prompt_en ? `<p class="en-sub" style="font-size:0.9rem;">${escapeHtml(sg.prompt_en)}</p>` : ""}
          ${(sg.structure_outline || []).map((st) => `
            <div class="outline-step">
              <strong>${escapeHtml(st.step)}</strong>
              <span>${highlightGlossaryText(st.guidance_vi)}</span>
            </div>
          `).join("")}
          ${sg.key_concepts && sg.key_concepts.length ? `
            <h3>Khái niệm trọng tâm nên nhắc tới</h3>
            <div class="filter-pills">
              ${sg.key_concepts.map((c) => `<span class="badge ready">${escapeHtml(c)}</span>`).join("")}
            </div>
          ` : ""}
          ${sg.self_check_checklist && sg.self_check_checklist.length ? `
            <h3>Checklist tự rà soát trước khi nộp bài</h3>
            <ul>
              ${sg.self_check_checklist.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}
            </ul>
          ` : ""}
        </div>
      `;
    }

    // Reading / Transcript Bilingual Sections
    if (lesson.sections && lesson.sections.length) {
      mainHtml += `
        <div id="sec-reading" class="card">
          <div class="toolbar-row">
            <h2 style="margin:0;">📄 Nội dung đọc hiểu song ngữ</h2>
            <div class="segmented" id="readingModeSwitch">
              <button class="seg-btn ${state.readingMode === "bilingual" ? "active" : ""}" data-rm="bilingual">Song ngữ đối chiếu</button>
              <button class="seg-btn ${state.readingMode === "vi" ? "active" : ""}" data-rm="vi">Chỉ Tiếng Việt</button>
              <button class="seg-btn ${state.readingMode === "en" ? "active" : ""}" data-rm="en">English gốc</button>
            </div>
          </div>
          <div id="sectionsContainer"></div>
        </div>
      `;
    }

    // Lesson Glossary chips
    if (matchedGlossary.length) {
      mainHtml += `
        <div id="sec-glossary" class="card">
          <h2>🔑 Thuật ngữ quan trọng trong bài (${matchedGlossary.length})</h2>
          <div class="glossary-grid">
            ${matchedGlossary.map((t) => renderTermCardHtml(t)).join("")}
          </div>
        </div>
      `;
    }

    // APA Citation Card
    if (lesson.citation_apa) {
      mainHtml += `
        <div id="sec-citation" class="card citation-card">
          <h3>📚 Trích dẫn nguồn (APA) &amp; Bản quyền</h3>
          <p class="citation-text">${escapeHtml(lesson.citation_apa)}</p>
          ${lesson.source_url ? `<a class="btn-outline" href="${escapeHtml(lesson.source_url)}" target="_blank" rel="noopener">Xem nguyên văn tiếng Anh tại Noba Project ↗</a>` : ""}
        </div>
      `;
    }

    mainHtml += buildLessonPagerHtml(item.slug);

    const asideHtml = tocEntries.length >= 2
      ? `
        <aside id="lessonTocAside" class="lesson-toc-aside" aria-label="Mục lục bài học">
          <div class="toc-aside-head">
            <span class="toc-aside-title">📑 Mục lục bài học</span>
            <span id="tocReadPct" class="toc-read-pct">0%</span>
          </div>
          <div class="toc-read-track"><div id="tocReadFill" class="toc-read-fill"></div></div>
          <p class="toc-meta-line">Bài ${escapeHtml(code)} • ${tocEntries.length} mục${item.duration ? ` • ${escapeHtml(item.duration)}` : ""}</p>
          <div class="toc-list">${tocButtonsHtml}</div>
          <div class="toc-aside-actions">
            <button type="button" class="toc-aside-btn" id="btnTocTop">↑ Đầu bài</button>
            <button type="button" class="toc-aside-btn" id="btnTocAll">📑 Toàn khóa</button>
          </div>
        </aside>
      `
      : "";

    el.lessonContainer.innerHTML = asideHtml
      ? `<div class="lesson-workspace"><div class="lesson-main-col">${mainHtml}</div>${asideHtml}</div>`
      : mainHtml;

    // Bind events inside lesson
    if (lesson.sections && lesson.sections.length) {
      renderSections(lesson.sections);
      document.querySelectorAll("#readingModeSwitch .seg-btn").forEach((b) => {
        b.addEventListener("click", () => {
          state.readingMode = b.dataset.rm;
          document.querySelectorAll("#readingModeSwitch .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
          renderSections(lesson.sections);
          attachLessonScrollSpy();
        });
      });
    }

    el.lessonContainer.querySelectorAll(".toc-jump[data-toc-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        scrollToSectionId(btn.dataset.tocTarget);
      });
    });

    document.getElementById("btnTocTop")?.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    document.getElementById("btnTocAll")?.addEventListener("click", () => {
      switchView("toc");
    });

    el.lessonContainer.querySelectorAll(".figure-card").forEach((fig) => {
      fig.addEventListener("click", () => {
        el.lightboxImg.src = fig.dataset.src;
        el.lightboxCaption.textContent = fig.dataset.cap || "";
        el.lightbox.classList.remove("hidden");
      });
    });

    bindPagerLinks(el.lessonContainer);
    bindGlossaryChips(el.lessonContainer);

    if (lesson.audio_vi_path) {
      await initAudioSync(lesson);
    }

    attachLessonScrollSpy();
  }

  function renderSections(sections) {
    const container = document.getElementById("sectionsContainer");
    if (!container) return;
    const mode = state.readingMode;
    container.innerHTML = sections.map((sec, idx) => {
      const paras = (sec.paragraphs || []).map((p) => {
        if (mode === "vi") {
          return `<div class="para-pair single"><div class="para-box"><span class="para-lang">Tiếng Việt</span><div>${highlightGlossaryText(p.vi)}</div></div></div>`;
        }
        if (mode === "en") {
          return `<div class="para-pair single"><div class="para-box en"><span class="para-lang">English</span><div>${highlightGlossaryText(p.en)}</div></div></div>`;
        }
        return `
          <div class="para-pair">
            <div class="para-box en"><span class="para-lang">English</span><div>${highlightGlossaryText(p.en)}</div></div>
            <div class="para-box"><span class="para-lang">Tiếng Việt</span><div>${highlightGlossaryText(p.vi)}</div></div>
          </div>
        `;
      }).join("");

      return `
        <div id="sec-part-${idx}" class="bilingual-section">
          <h2>
            ${escapeHtml(sec.heading_vi || sec.heading_en)}
            ${sec.heading_en && sec.heading_vi ? `<small>${escapeHtml(sec.heading_en)}</small>` : ""}
          </h2>
          ${paras}
        </div>
      `;
    }).join("");
    bindGlossaryChips(container);
  }

  function bindGlossaryChips(root) {
    root.querySelectorAll(".glossary-chip").forEach((chip) => {
      chip.addEventListener("click", () => showGlossaryPopover(chip.dataset.gid));
    });
  }

  async function initAudioSync(lesson) {
    const audio = document.getElementById("lessonAudio");
    const cueListEl = document.getElementById("cueList");
    if (!audio) return;

    document.querySelectorAll("#speedSwitch .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        audio.playbackRate = parseFloat(b.dataset.rate);
        document.querySelectorAll("#speedSwitch .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      });
    });

    if (!cueListEl) return;

    document.querySelectorAll("#subModeSwitch .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.subMode = b.dataset.sub;
        document.querySelectorAll("#subModeSwitch .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderCueRows();
      });
    });

    let enCues = [];
    let viCues = [];
    try {
      if (lesson.subtitle_en_vtt) {
        const r = await fetch(lesson.subtitle_en_vtt);
        if (r.ok) enCues = parseVtt(await r.text());
      }
      if (lesson.subtitle_vi_vtt) {
        const r = await fetch(lesson.subtitle_vi_vtt);
        if (r.ok) viCues = parseVtt(await r.text());
      }
    } catch (_) {}

    const count = Math.max(enCues.length, viCues.length);
    state.cues = [];
    for (let i = 0; i < count; i++) {
      const base = viCues[i] || enCues[i];
      state.cues.push({
        startMs: base.startMs,
        endMs: base.endMs,
        en: enCues[i] ? enCues[i].text : "",
        vi: viCues[i] ? viCues[i].text : "",
      });
    }

    function renderCueRows() {
      if (!state.cues.length) {
        cueListEl.innerHTML = `<div class="loading-box">Chưa có file phụ đề .vtt đi kèm.</div>`;
        return;
      }
      cueListEl.innerHTML = state.cues.map((c, idx) => `
        <div class="cue-row ${idx === state.activeCueIndex ? "active" : ""}" data-idx="${idx}">
          <div class="cue-time">${formatTimeShort(c.startMs)}</div>
          <div>
            ${state.subMode !== "en" && c.vi ? `<div class="cue-vi">${escapeHtml(c.vi)}</div>` : ""}
            ${state.subMode !== "vi" && c.en ? `<div class="cue-en">${escapeHtml(c.en)}</div>` : ""}
          </div>
        </div>
      `).join("");

      cueListEl.querySelectorAll(".cue-row").forEach((row) => {
        row.addEventListener("click", () => {
          const idx = parseInt(row.dataset.idx, 10);
          audio.currentTime = state.cues[idx].startMs / 1000;
          audio.play().catch(() => {});
        });
      });
    }

    renderCueRows();

    audio.addEventListener("timeupdate", () => {
      const nowMs = audio.currentTime * 1000;
      const idx = state.cues.findIndex((c) => nowMs >= c.startMs && nowMs <= c.endMs);
      if (idx !== -1 && idx !== state.activeCueIndex) {
        state.activeCueIndex = idx;
        cueListEl.querySelectorAll(".cue-row").forEach((r, i) => {
          r.classList.toggle("active", i === idx);
        });
        const activeRow = cueListEl.querySelector(`.cue-row[data-idx="${idx}"]`);
        if (activeRow) activeRow.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  }

  // Tier 2: Course-Wide Syllabus & Table of Contents
  function renderCourseToc() {
    if (!state.course || !el.tocViewContent) return;
    const allItems = flattenCourseItems();
    const total = allItems.length;
    const readyCount = allItems.filter((x) => x.item.status === "ready").length;
    const videoCount = allItems.filter((x) => x.item.kind === "video").length;
    const readingCount = allItems.filter((x) => x.item.kind === "reading").length;
    const doneCount = allItems.filter((x) => state.completed.has(x.item.slug)).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;

    const q = state.tocQuery.trim().toLowerCase();
    const f = state.tocFilter;
    const allCollapsed = state.course.modules.every((m) => state.tocCollapsedMods.has(m.id));

    const quickPills = state.course.modules.map((m) => `
      <button type="button" class="toc-mod-pill" data-toc-mod-jump="toc-mod-${escapeHtml(m.id)}">Module ${m.number}</button>
    `).join("");

    const chaptersHtml = state.course.modules.map((mod) => {
      const modItems = mod.items.map((item, idx) => ({ item, code: `${mod.number}.${idx + 1}` }));
      const filtered = modItems.filter(({ item }) => {
        if (f === "ready" && item.status !== "ready") return false;
        if (f === "video" && item.kind !== "video") return false;
        if (f === "reading" && item.kind !== "reading") return false;
        if (!q) return true;
        return (
          (item.title_vi || "").toLowerCase().includes(q) ||
          (item.title_en || "").toLowerCase().includes(q) ||
          (item.group_vi || "").toLowerCase().includes(q) ||
          (mod.title_vi || "").toLowerCase().includes(q)
        );
      });
      if ((q || f !== "all") && filtered.length === 0) return "";

      const modDone = mod.items.filter((i) => state.completed.has(i.slug)).length;
      const modReady = mod.items.filter((i) => i.status === "ready").length;
      const modPct = mod.items.length ? Math.round((modDone / mod.items.length) * 100) : 0;
      const modDriveUrl = mod.drive_folder_id
        ? `https://drive.google.com/drive/folders/${mod.drive_folder_id}`
        : state.course.drive_folder_url;
      const isCollapsed = !q && f === "all" && state.tocCollapsedMods.has(mod.id);

      let lastGroup = null;
      const rowsHtml = filtered.map(({ item, code }) => {
        const groupBar = item.group_vi && item.group_vi !== lastGroup
          ? `<div class="toc-group-bar">${escapeHtml(item.group_vi)}</div>`
          : "";
        lastGroup = item.group_vi || lastGroup;
        const isDone = state.completed.has(item.slug);
        const isReady = item.status === "ready";
        const isExpanded = state.tocExpandedLessons.has(item.slug);
        const cached = state.lessonCache.get(item.slug);

        let subHtml = "";
        if (isReady && isExpanded) {
          if (cached && cached.sections && cached.sections.length) {
            subHtml = `
              <div class="toc-sub-list">
                ${cached.sections.map((sec, sIdx) => `
                  <button type="button" class="toc-sub-link" data-open-slug="${escapeHtml(item.slug)}" data-open-sec="sec-part-${sIdx}">
                    ↳ ${escapeHtml(sec.heading_vi || sec.heading_en || `Mục ${sIdx + 1}`)}
                  </button>
                `).join("")}
              </div>
            `;
          } else {
            subHtml = `<div class="toc-sub-list"><span class="toc-meta-line" style="margin:0;">Đang nạp danh sách đề mục...</span></div>`;
          }
        }

        return `
          ${groupBar}
          <div class="toc-row">
            <div class="toc-row-main">
              <input type="checkbox" class="lesson-check" data-check="${escapeHtml(item.slug)}" ${isDone ? "checked" : ""} title="Đánh dấu đã học" />
              <div class="toc-row-num">${code}</div>
              <div class="toc-row-content" data-open-slug="${escapeHtml(item.slug)}">
                <div class="toc-row-title-vi">${escapeHtml(item.title_vi || item.title_en)}</div>
                <div class="toc-row-title-en">${escapeHtml(item.title_en)}</div>
              </div>
              <div class="toc-row-right">
                <span class="badge kind-${escapeHtml(item.kind)}">${kindLabel(item.kind)}</span>
                ${item.duration ? `<span class="badge">${escapeHtml(item.duration)}</span>` : ""}
                <span class="badge ${isReady ? "ready" : ""}">${isReady ? "Sẵn sàng" : "Chưa tải"}</span>
                ${isReady ? `<button type="button" class="toc-expand-btn" data-expand-slug="${escapeHtml(item.slug)}">${isExpanded ? "▴ Ẩn mục" : "▾ Đề mục"}</button>` : ""}
              </div>
            </div>
            ${subHtml}
          </div>
        `;
      }).join("");

      return `
        <section id="toc-mod-${escapeHtml(mod.id)}" class="toc-chapter-card ${isCollapsed ? "collapsed" : ""}" data-toc-mod="${escapeHtml(mod.id)}">
          <div class="toc-chapter-head" data-toggle-mod="${escapeHtml(mod.id)}">
            <div class="toc-chapter-info">
              <div class="toc-chapter-eyebrow">
                <span>Chương / Module ${mod.number}</span>
                <span>•</span>
                <span>${isCollapsed ? "▸ Đang thu gọn" : "▾ Đang mở"}</span>
              </div>
              <h2 class="toc-chapter-title">${escapeHtml(mod.title_vi)}</h2>
              <div class="toc-chapter-en">${escapeHtml(mod.title_en)}</div>
              ${mod.description_vi ? `<p class="toc-chapter-desc">${escapeHtml(mod.description_vi)}</p>` : ""}
            </div>
            <div class="toc-chapter-side">
              <div class="toc-chapter-stats">${modDone}/${mod.items.length} hoàn thành • ${modReady} sẵn sàng</div>
              <div class="toc-chapter-bar"><div class="toc-chapter-bar-fill" style="width:${modPct}%"></div></div>
              <div class="toc-chapter-actions">
                <a class="btn-outline" style="padding:4px 10px;font-size:0.74rem;" href="${escapeHtml(modDriveUrl)}" target="_blank" rel="noopener" data-stop-prop="1">📂 Drive M${mod.number} ↗</a>
              </div>
            </div>
          </div>
          <div class="toc-chapter-body">${rowsHtml}</div>
        </section>
      `;
    }).join("");

    el.tocViewContent.innerHTML = `
      <div class="section-header">
        <div>
          <h1>📑 Mục lục Toàn khóa học</h1>
          <p class="subtitle">Cấu trúc 7 học phần khóa Nhập môn Tâm lý học (Đại học Yale) — nhấn tên bài để học hoặc bấm <strong>▾ Đề mục</strong> để nhảy thẳng tới từng mục con.</p>
        </div>
      </div>

      <div class="toc-stats-grid">
        <div class="toc-stat-card"><div class="toc-stat-num">${state.course.modules.length}</div><div class="toc-stat-lbl">Học phần (Modules)</div></div>
        <div class="toc-stat-card"><div class="toc-stat-num">${readyCount}/${total}</div><div class="toc-stat-lbl">Bài đã sẵn sàng</div></div>
        <div class="toc-stat-card"><div class="toc-stat-num">${videoCount}</div><div class="toc-stat-lbl">Bài giảng Video</div></div>
        <div class="toc-stat-card"><div class="toc-stat-num">${readingCount}</div><div class="toc-stat-lbl">Bài đọc học thuật</div></div>
        <div class="toc-stat-card"><div class="toc-stat-num">${state.glossary.length}</div><div class="toc-stat-lbl">Thuật ngữ • ${pct}% xong</div></div>
      </div>

      <div class="toc-toolbar">
        <div class="toc-toolbar-top">
          <div class="filter-pills" style="margin:0;">
            <button type="button" class="filter-pill ${f === "all" ? "active" : ""}" data-toc-filter="all">Tất cả (${total})</button>
            <button type="button" class="filter-pill ${f === "ready" ? "active" : ""}" data-toc-filter="ready">✅ Sẵn sàng (${readyCount})</button>
            <button type="button" class="filter-pill ${f === "video" ? "active" : ""}" data-toc-filter="video">▶ Video (${videoCount})</button>
            <button type="button" class="filter-pill ${f === "reading" ? "active" : ""}" data-toc-filter="reading">📄 Bài đọc (${readingCount})</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex:1 1 280px;justify-content:flex-end;">
            <input id="tocSearchInput" class="toc-search-input" type="search" value="${escapeHtml(state.tocQuery)}" placeholder="Lọc nhanh trong mục lục..." />
            <button type="button" class="btn-outline" id="tocToggleAllBtn" style="white-space:nowrap;padding:7px 12px;font-size:0.8rem;">${allCollapsed ? "Mở tất cả" : "Thu gọn tất cả"}</button>
          </div>
        </div>
        <div class="toc-quick-mods">
          <span class="toc-quick-label">Nhảy nhanh:</span>
          ${quickPills}
        </div>
      </div>

      ${chaptersHtml || `<div class="card"><div class="loading-box">Không tìm thấy bài học nào khớp bộ lọc.</div></div>`}
    `;

    // Bind TOC controls
    el.tocViewContent.querySelectorAll("[data-toc-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tocFilter = btn.dataset.tocFilter;
        renderCourseToc();
      });
    });

    const tocSearch = document.getElementById("tocSearchInput");
    tocSearch?.addEventListener("input", (e) => {
      state.tocQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderCourseToc();
      const refocused = document.getElementById("tocSearchInput");
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(pos, pos);
      }
    });

    document.getElementById("tocToggleAllBtn")?.addEventListener("click", () => {
      const shouldExpand = state.course.modules.every((m) => state.tocCollapsedMods.has(m.id));
      state.tocCollapsedMods.clear();
      if (!shouldExpand) {
        state.course.modules.forEach((m) => state.tocCollapsedMods.add(m.id));
      }
      renderCourseToc();
    });

    el.tocViewContent.querySelectorAll("[data-toc-mod-jump]").forEach((pill) => {
      pill.addEventListener("click", () => {
        const modId = pill.dataset.tocModJump.replace("toc-mod-", "");
        state.tocCollapsedMods.delete(modId);
        renderCourseToc();
        requestAnimationFrame(() => scrollToSectionId(pill.dataset.tocModJump));
      });
    });

    el.tocViewContent.querySelectorAll("[data-stop-prop]").forEach((a) => {
      a.addEventListener("click", (e) => e.stopPropagation());
    });

    el.tocViewContent.querySelectorAll("[data-toggle-mod]").forEach((head) => {
      head.addEventListener("click", () => {
        const mid = head.dataset.toggleMod;
        if (state.tocCollapsedMods.has(mid)) state.tocCollapsedMods.delete(mid);
        else state.tocCollapsedMods.add(mid);
        renderCourseToc();
      });
    });

    el.tocViewContent.querySelectorAll("input[data-check]").forEach((chk) => {
      chk.addEventListener("click", (e) => {
        e.stopPropagation();
        const slug = chk.dataset.check;
        if (chk.checked) state.completed.add(slug);
        else state.completed.delete(slug);
        saveCompleted();
      });
    });

    el.tocViewContent.querySelectorAll("[data-open-slug]").forEach((node) => {
      node.addEventListener("click", () => {
        const slug = node.dataset.openSlug;
        const secId = node.dataset.openSec || null;
        switchView("lessons", false);
        selectLesson(slug, secId);
      });
    });

    el.tocViewContent.querySelectorAll("[data-expand-slug]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const slug = btn.dataset.expandSlug;
        if (state.tocExpandedLessons.has(slug)) {
          state.tocExpandedLessons.delete(slug);
          renderCourseToc();
          return;
        }
        state.tocExpandedLessons.add(slug);
        renderCourseToc();
        const found = findItemBySlug(slug);
        if (found && !state.lessonCache.has(slug)) {
          try {
            await fetchLessonCached(found.item);
            if (document.getElementById("view-toc")?.classList.contains("active")) {
              renderCourseToc();
            }
          } catch (_) {
            state.tocExpandedLessons.delete(slug);
            renderCourseToc();
          }
        }
      });
    });
  }

  function renderTermCardHtml(t) {
    return `
      <div class="term-card">
        <div class="term-card-top">
          <span class="term-en">${escapeHtml(t.term_en)}</span>
          <span class="badge">${escapeHtml(t.module.toUpperCase())}</span>
        </div>
        <div class="term-vi">${escapeHtml(t.term_vi)}</div>
        <p class="term-def">${escapeHtml(t.definition_vi)}</p>
        ${t.example_vi ? `<p class="term-ex">Ví dụ: ${escapeHtml(t.example_vi)}</p>` : ""}
      </div>
    `;
  }

  function renderGlossary() {
    el.glossaryCountBadge.textContent = state.glossary.length;
    const mods = ["all", "m1", "m2", "m3", "m4", "m5", "m6", "m7"];
    el.glossaryFilters.innerHTML = mods.map((m) => `
      <button class="filter-pill ${state.glossaryModule === m ? "active" : ""}" data-mod="${m}">
        ${m === "all" ? `Tất cả (${state.glossary.length})` : m.toUpperCase()}
      </button>
    `).join("");

    el.glossaryFilters.querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.glossaryModule = btn.dataset.mod;
        renderGlossary();
      });
    });

    const q = state.glossaryQuery.trim().toLowerCase();
    const list = state.glossary.filter((t) => {
      if (state.glossaryModule !== "all" && t.module !== state.glossaryModule) return false;
      if (!q) return true;
      return (
        t.term_en.toLowerCase().includes(q) ||
        t.term_vi.toLowerCase().includes(q) ||
        t.definition_vi.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });

    el.glossaryGrid.innerHTML = list.length
      ? list.map(renderTermCardHtml).join("")
      : `<div class="loading-box">Không tìm thấy thuật ngữ phù hợp.</div>`;
  }

  function renderWorkflow() {
    const dm = state.driveManifest;
    const rootUrl = dm?.root_folder?.url || state.course?.drive_folder_url || "#";
    const subfolders = dm?.subfolders || {};
    const folderItems = Object.entries(subfolders).map(([name, info]) => `
      <a class="drive-folder-item" href="${escapeHtml(info.url)}" target="_blank" rel="noopener">
        <span>📁 ${escapeHtml(name)}</span>
        <span>↗</span>
      </a>
    `).join("");

    el.workflowContent.innerHTML = `
      <div class="card">
        <h2>☁️ Thư mục Google Drive khóa học</h2>
        <p>Mọi video gốc từ Coursera, file MP4 đã lồng tiếng Việt (giọng <strong>Nam — ElevenLabs v4</strong>) kèm phụ đề tiếng Anh gắn cứng đều lưu riêng tư tại đây.</p>
        <a class="btn-primary" href="${escapeHtml(rootUrl)}" target="_blank" rel="noopener">Mở thư mục gốc trên Google Drive ↗</a>
        <div class="drive-folder-list">${folderItems}</div>
      </div>

      <div class="card">
        <h2>🦀 Quy trình đồng bộ với Rust Course Studio</h2>
        <ol>
          <li>Mở khóa học trên Coursera bằng Chrome/Edge/Brave đã đăng nhập.</li>
          <li>Dùng extension <strong>Course Studio</strong> để đồng bộ mục lục, dịch Reading, tạo khung gợi ý bài tập và tải video/phụ đề từ mục <em>Downloads</em> chính thức.</li>
          <li>Công cụ Rust <code>course-studio</code> lồng tiếng Việt qua ElevenLabs <code>eleven_v4</code>, burn-in phụ đề tiếng Anh bằng <code>ffmpeg</code> thành MP4 lưu Drive, đồng thời xuất bản ghi nhẹ (<code>.json</code>, <code>.vtt</code>, <code>.mp3</code>, ảnh Việt hóa) lên GitHub Pages này.</li>
        </ol>
      </div>
    `;
  }

  async function init() {
    applyTheme(localStorage.getItem(STORAGE_THEME_KEY) || "light");

    el.menuToggle.addEventListener("click", () => {
      el.sidebar.classList.toggle("open");
      el.backdrop.classList.toggle("hidden");
    });
    el.backdrop.addEventListener("click", closeSidebarMobile);
    el.themeToggle.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    el.sidebarSearch.addEventListener("input", (e) => {
      state.sidebarQuery = e.target.value;
      renderSidebar();
    });

    el.sidebarToggleAll?.addEventListener("click", () => {
      if (!state.course) return;
      const shouldExpand = state.course.modules.every((m) => state.sidebarCollapsedMods.has(m.id));
      state.sidebarCollapsedMods.clear();
      if (!shouldExpand) {
        state.course.modules.forEach((m) => state.sidebarCollapsedMods.add(m.id));
      }
      renderSidebar();
    });

    el.glossarySearch.addEventListener("input", (e) => {
      state.glossaryQuery = e.target.value;
      renderGlossary();
    });

    el.popClose.addEventListener("click", () => el.popover.classList.add("hidden"));
    el.lightboxClose.addEventListener("click", () => el.lightbox.classList.add("hidden"));
    el.lightbox.addEventListener("click", (e) => {
      if (e.target === el.lightbox) el.lightbox.classList.add("hidden");
    });

    const [courseRes, glossRes, driveRes] = await Promise.all([
      fetch("data/course.json"),
      fetch("data/glossary.json"),
      fetch("data/drive_manifest.json").catch(() => null),
    ]);

    state.course = await courseRes.json();
    const glossData = await glossRes.json();
    state.glossary = glossData.terms || [];
    if (driveRes && driveRes.ok) {
      state.driveManifest = await driveRes.json();
    }

    updateProgress();
    renderGlossary();
    renderWorkflow();
    renderCourseToc();

    const hash = window.location.hash || "";
    if (hash === "#toc") {
      renderSidebar();
      switchView("toc", false);
      return;
    }

    // Check URL hash or pick first ready lesson
    let initialSlug = null;
    const hashMatch = hash.match(/lesson=([^&]+)/);
    if (hashMatch) initialSlug = decodeURIComponent(hashMatch[1]);
    if (!initialSlug || !findItemBySlug(initialSlug)) {
      for (const m of state.course.modules) {
        const ready = m.items.find((i) => i.status === "ready");
        if (ready) { initialSlug = ready.slug; break; }
      }
      if (!initialSlug && state.course.modules[0]?.items[0]) {
        initialSlug = state.course.modules[0].items[0].slug;
      }
    }
    if (initialSlug) await selectLesson(initialSlug);
    else renderSidebar();
  }

  init().catch((err) => {
    el.lessonContainer.innerHTML = `<div class="card"><h2>Lỗi khởi tạo dữ liệu</h2><p>${escapeHtml(err.message)}</p></div>`;
  });
})();
