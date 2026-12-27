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
    cues: [],
    activeCueIndex: -1,
  };

  // Elements
  const el = {
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    menuToggle: document.getElementById("menuToggle"),
    themeToggle: document.getElementById("themeToggle"),
    moduleList: document.getElementById("moduleList"),
    sidebarSearch: document.getElementById("sidebarSearch"),
    progressText: document.getElementById("progressText"),
    progressFill: document.getElementById("progressFill"),
    lessonContainer: document.getElementById("lessonContainer"),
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

  function switchView(viewName) {
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewName);
    });
    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });
    closeSidebarMobile();
  }

  function closeSidebarMobile() {
    el.sidebar.classList.remove("open");
    el.backdrop.classList.add("hidden");
  }

  function saveCompleted() {
    localStorage.setItem(STORAGE_DONE_KEY, JSON.stringify([...state.completed]));
    updateProgress();
  }

  function updateProgress() {
    if (!state.course) return;
    let total = 0;
    let done = 0;
    for (const mod of state.course.modules) {
      for (const item of mod.items) {
        total++;
        if (state.completed.has(item.slug)) done++;
      }
    }
    const pct = total ? Math.round((done / total) * 100) : 0;
    el.progressText.textContent = `${done} / ${total} bài (${pct}%)`;
    el.progressFill.style.width = `${pct}%`;
  }

  function kindLabel(kind) {
    switch (kind) {
      case "video": return "▶ Video";
      case "audio": return "🎧 Audio";
      case "practice": return "✏️ Bài tập";
      default: return "📄 Reading";
    }
  }

  function renderSidebar() {
    if (!state.course) return;
    const q = state.sidebarQuery.trim().toLowerCase();
    const html = state.course.modules.map((mod) => {
      const filteredItems = mod.items.filter((it) => {
        if (!q) return true;
        return (
          (it.title_vi || "").toLowerCase().includes(q) ||
          (it.title_en || "").toLowerCase().includes(q)
        );
      });
      if (q && filteredItems.length === 0) return "";
      const modReady = mod.items.filter((i) => i.status === "ready").length;
      const itemsHtml = filteredItems.map((it) => {
        const isActive = state.activeSlug === it.slug;
        const isDone = state.completed.has(it.slug);
        const isReady = it.status === "ready";
        return `
          <div class="lesson-item ${isActive ? "active" : ""}" data-slug="${escapeHtml(it.slug)}">
            <input type="checkbox" class="lesson-check" data-check="${escapeHtml(it.slug)}" ${isDone ? "checked" : ""} title="Đánh dấu đã học" />
            <div class="lesson-meta">
              <div class="lesson-title-vi">${escapeHtml(it.title_vi || it.title_en)}</div>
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

      return `
        <div class="module-group" data-mod="${escapeHtml(mod.id)}">
          <button class="module-toggle" type="button">
            <div>
              <span class="mod-title">Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
              <span class="mod-sub">${escapeHtml(mod.title_en)} • ${modReady}/${mod.items.length} sẵn sàng</span>
            </div>
            <span class="mod-caret">▾</span>
          </button>
          <div class="module-items">${itemsHtml}</div>
        </div>
      `;
    }).join("");

    el.moduleList.innerHTML = html || `<div class="loading-box">Không tìm thấy bài học phù hợp.</div>`;

    el.moduleList.querySelectorAll(".module-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.closest(".module-group").classList.toggle("collapsed");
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
      for (const item of mod.items) {
        if (item.slug === slug) return { mod, item };
      }
    }
    return null;
  }

  function highlightGlossaryText(text) {
    let out = escapeHtml(text);
    if (!state.glossary.length || !text) return out;
    // Match longer terms first, limit to avoid noise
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

  async function selectLesson(slug) {
    state.activeSlug = slug;
    window.location.hash = `lesson=${encodeURIComponent(slug)}`;
    renderSidebar();
    const found = findItemBySlug(slug);
    if (!found) return;
    const { mod, item } = found;

    if (!item.lesson_file || item.status !== "ready") {
      renderPlannedLesson(mod, item);
      return;
    }

    el.lessonContainer.innerHTML = `<div class="loading-box">Đang tải nội dung bài học...</div>`;
    try {
      const res = await fetch(item.lesson_file);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const lesson = await res.json();
      state.activeLesson = lesson;
      await renderLesson(mod, item, lesson);
    } catch (err) {
      el.lessonContainer.innerHTML = `<div class="card"><h2>Chưa thể tải bài học</h2><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  function renderPlannedLesson(mod, item) {
    const modDriveUrl = mod.drive_folder_id
      ? `https://drive.google.com/drive/folders/${mod.drive_folder_id}`
      : state.course.drive_folder_url;

    el.lessonContainer.innerHTML = `
      <div class="lesson-hero">
        <div class="lesson-eyebrow">
          <span>Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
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
          <button class="btn-outline" id="btnGoWorkflow" type="button">⚙️ Xem hướng dẫn quy trình</button>
        </div>
      </div>
    `;
    document.getElementById("btnGoWorkflow")?.addEventListener("click", () => switchView("workflow"));
  }

  async function renderLesson(mod, item, lesson) {
    const driveId = lesson.drive_file_id || item.drive_file_id;
    const driveUrl = lesson.drive_video_url || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null);

    let html = `
      <div class="lesson-hero">
        <div class="lesson-eyebrow">
          <span>Module ${mod.number}: ${escapeHtml(mod.title_vi)}</span>
          <span>•</span>
          <span>${kindLabel(lesson.kind || item.kind)}</span>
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

    // Key Takeaways
    if (lesson.key_takeaways_vi && lesson.key_takeaways_vi.length) {
      html += `
        <div class="card">
          <h2>💡 Điểm cốt lõi cần nhớ</h2>
          <ul class="takeaways-list">
            ${lesson.key_takeaways_vi.map((k) => `<li>${highlightGlossaryText(k)}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    // Drive Dubbed Video Player (MP4 + burned-in EN subs)
    if (driveId || driveUrl) {
      html += `
        <div class="card">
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
      html += `
        <div class="audio-panel">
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
      html += `
        <div class="card">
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
      html += `
        <div class="card">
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
      html += `
        <div class="card">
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
    if (lesson.glossary_ids && lesson.glossary_ids.length) {
      const matched = lesson.glossary_ids
        .map((id) => state.glossary.find((g) => g.id === id))
        .filter(Boolean);
      if (matched.length) {
        html += `
          <div class="card">
            <h2>🔑 Thuật ngữ quan trọng trong bài</h2>
            <div class="glossary-grid">
              ${matched.map((t) => renderTermCardHtml(t)).join("")}
            </div>
          </div>
        `;
      }
    }

    if (lesson.citation_apa) {
      html += `
        <div class="card citation-card">
          <h3>📚 Trích dẫn nguồn (APA) &amp; Bản quyền</h3>
          <p class="citation-text">${escapeHtml(lesson.citation_apa)}</p>
          ${lesson.source_url ? `<a class="btn-outline" href="${escapeHtml(lesson.source_url)}" target="_blank" rel="noopener">Xem nguyên văn tiếng Anh tại Noba Project ↗</a>` : ""}
        </div>
      `;
    }

    el.lessonContainer.innerHTML = html;

    // Bind events inside lesson
    if (lesson.sections && lesson.sections.length) {
      renderSections(lesson.sections);
      document.querySelectorAll("#readingModeSwitch .seg-btn").forEach((b) => {
        b.addEventListener("click", () => {
          state.readingMode = b.dataset.rm;
          document.querySelectorAll("#readingModeSwitch .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
          renderSections(lesson.sections);
        });
      });
    }

    el.lessonContainer.querySelectorAll(".figure-card").forEach((fig) => {
      fig.addEventListener("click", () => {
        el.lightboxImg.src = fig.dataset.src;
        el.lightboxCaption.textContent = fig.dataset.cap || "";
        el.lightbox.classList.remove("hidden");
      });
    });

    bindGlossaryChips(el.lessonContainer);

    if (lesson.audio_vi_path) {
      await initAudioSync(lesson);
    }
  }

  function renderSections(sections) {
    const container = document.getElementById("sectionsContainer");
    if (!container) return;
    const mode = state.readingMode;
    container.innerHTML = sections.map((sec) => {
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
        <div class="bilingual-section">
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

    // Check URL hash or pick first ready lesson
    let initialSlug = null;
    const hashMatch = window.location.hash.match(/lesson=([^&]+)/);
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
