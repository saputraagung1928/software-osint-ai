(() => {
  "use strict";

  // ---------- Application State ----------
  const state = {
    preset: "all",
    dork: {
      name: "",
      username: "",
      domain: "",
      org: "",
    },
    paragraph: "",
    extracted: {
      emails: [],
      phones: [],
      handles: [],
      domains: [],
      orgs: [],
      locations: [],
      urls: [],
    },
    biodata: {
      name: "",
      alias: "",
      org: "",
      location: "",
      email: "",
      phone: "",
      domain: "",
    },
    logic: {
      score: 0,
      rules: [],
      summary: "",
    },
    graph: {
      nodes: [],
      edges: [],
      filter: "all",
      selectedNodeId: null,
      positions: {},
    },
  };

  // ---------- DOM References ----------
  const el = {
    dorkName: document.getElementById("dork-name"),
    dorkUsername: document.getElementById("dork-username"),
    dorkDomain: document.getElementById("dork-domain"),
    dorkOrg: document.getElementById("dork-org"),
    dorkPresetBtns: document.getElementById("dork-preset-buttons"),
    dorkPreview: document.getElementById("dork-query-preview"),
    btnCopyDork: document.getElementById("btn-copy-dork"),
    btnOpenGoogle: document.getElementById("btn-open-google"),

    paragraph: document.getElementById("central-paragraph"),
    extractedEntities: document.getElementById("extracted-entities"),
    btnSyncParagraph: document.getElementById("btn-sync-paragraph"),

    bioAvatar: document.getElementById("bio-avatar"),
    bioDisplayName: document.getElementById("bio-display-name"),
    bioDisplayRole: document.getElementById("bio-display-role"),
    bioDisplayTags: document.getElementById("bio-display-tags"),
    confidenceBadge: document.getElementById("confidence-badge"),

    bioName: document.getElementById("bio-name"),
    bioAlias: document.getElementById("bio-alias"),
    bioOrg: document.getElementById("bio-org"),
    bioLocation: document.getElementById("bio-location"),
    bioEmail: document.getElementById("bio-email"),
    bioPhone: document.getElementById("bio-phone"),
    bioDomain: document.getElementById("bio-domain"),

    logicScoreText: document.getElementById("logic-score-text"),
    logicScoreFill: document.getElementById("logic-score-fill"),
    logicSummary: document.getElementById("logic-summary"),
    logicRulesList: document.getElementById("logic-rules-list"),

    graphSvg: document.getElementById("osint-graph"),
    graphEdges: document.getElementById("graph-edges"),
    graphNodes: document.getElementById("graph-nodes"),
    graphFilter: document.getElementById("graph-filter"),
    btnRecenterGraph: document.getElementById("btn-recenter-graph"),
    nodeInspectorBody: document.getElementById("node-inspector-body"),

    btnLoadSample: document.getElementById("btn-load-sample"),
    btnExportJson: document.getElementById("btn-export-json"),
    btnExportMd: document.getElementById("btn-export-md"),
    btnReset: document.getElementById("btn-reset"),
  };

  // ---------- 1. Google OSINT Dork Engine ----------
  function buildGoogleDork() {
    const { name, username, domain, org } = state.dork;
    const parts = [];

    if (name.trim()) parts.push(`"${name.trim()}"`);
    if (username.trim()) {
      const cleanUser = username.trim().replace(/^@/, "");
      parts.push(`("${cleanUser}" OR "@${cleanUser}")`);
    }
    if (org.trim()) parts.push(`"${org.trim()}"`);

    const cleanDomain = domain.trim().replace(/^https?:\/\//, "").split("/")[0];

    switch (state.preset) {
      case "social":
        parts.push("(site:linkedin.com OR site:instagram.com OR site:x.com OR site:facebook.com OR site:tiktok.com)");
        break;
      case "docs":
        parts.push("(filetype:pdf OR filetype:docx OR filetype:xlsx OR filetype:pptx)");
        if (cleanDomain) parts.push(`site:${cleanDomain}`);
        break;
      case "code":
        parts.push("(site:github.com OR site:gitlab.com OR site:stackoverflow.com OR site:pastebin.com)");
        break;
      case "news":
        parts.push('(inurl:news OR inurl:artikel OR inurl:berita OR "siaran pers")');
        break;
      case "all":
      default:
        if (cleanDomain) {
          parts.push(`(site:${cleanDomain} OR "${cleanDomain}")`);
        }
        break;
    }

    const query = parts.join(" ").trim();
    if (!query) {
      el.dorkPreview.textContent = "Masukkan parameter target untuk membuat query Google OSINT...";
      el.btnOpenGoogle.href = "https://www.google.com";
      return "";
    }

    el.dorkPreview.textContent = query;
    el.btnOpenGoogle.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    return query;
  }

  // ---------- 2. Central Paragraph Entity Extractor ----------
  function extractEntitiesFromParagraph(text) {
    const unique = (arr) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))];

    const emails = unique(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []);
    const phones = unique(text.match(/(?:\+62|62|08|\+\d{1,3})[\s-]?(?:\d[\s-]?){7,13}\d/g) || []);
    const handles = unique(
      (text.match(/(?:^|\s)@([a-zA-Z0-9._-]{3,30})/g) || []).map((h) => h.trim().replace(/^@/, ""))
    );
    const urls = unique(text.match(/(?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:\/[^\s,.;)]*)?/g) || []);

    // Separate pure domains from URLs and emails
    const emailSet = new Set(emails.map((e) => e.toLowerCase()));
    const domains = unique(
      urls
        .filter((u) => !emailSet.has(u.toLowerCase()))
        .map((u) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].toLowerCase())
        .filter((d) => d.includes(".") && !/^\d+\.\d+$/.test(d))
    );

    // Organization heuristics (PT ..., CV ..., Universitas ..., Yayasan ..., Corp/Inc/Ltd/Tech)
    const orgMatches =
      text.match(/\b(?:PT|CV|Yayasan|Universitas|Institut|Kementerian|BUMN)\s+[A-Z][A-Za-z0-9&.\s]{2,35}?(?=[,.;\n]|$|\s(?:yang|di|dan|adalah|berdomisili))/g) ||
      [];
    const orgs = unique(orgMatches);

    // Location heuristics (common Indonesian & global cities or "di <City>")
    const knownCities = [
      "Jakarta", "Bandung", "Surabaya", "Yogyakarta", "Semarang", "Medan", "Makassar",
      "Denpasar", "Bali", "Bekasi", "Tangerang", "Depok", "Bogor", "Malang", "Batam",
      "Singapore", "Singapura", "Kuala Lumpur", "Tokyo", "London", "New York", "Indonesia",
    ];
    const locations = unique(
      knownCities.filter((city) => new RegExp(`\\b${city}\\b`, "i").test(text))
    );

    state.extracted = { emails, phones, handles, domains, orgs, locations, urls };
    renderExtractedEntities();
    return state.extracted;
  }

  function renderExtractedEntities() {
    const { emails, phones, handles, domains, orgs, locations } = state.extracted;
    const chips = [];

    emails.forEach((v) => chips.push({ type: "Email", value: v }));
    phones.forEach((v) => chips.push({ type: "Telp", value: v }));
    handles.forEach((v) => chips.push({ type: "Handle", value: `@${v}` }));
    domains.forEach((v) => chips.push({ type: "Domain", value: v }));
    orgs.forEach((v) => chips.push({ type: "Org", value: v }));
    locations.forEach((v) => chips.push({ type: "Lokasi", value: v }));

    if (chips.length === 0) {
      el.extractedEntities.innerHTML = '<span class="muted">Belum ada entitas terdeteksi.</span>';
      return;
    }

    el.extractedEntities.innerHTML = chips
      .map((c) => `<span class="entity-chip"><strong>${escapeHtml(c.type)}</strong>${escapeHtml(c.value)}</span>`)
      .join("");
  }

  function syncParagraphToBiodata() {
    const ext = extractEntitiesFromParagraph(state.paragraph);

    // Fill empty or sync from extracted / dork inputs
    if (!state.biodata.name && state.dork.name) state.biodata.name = state.dork.name;
    if (!state.biodata.name && state.paragraph.trim()) {
      // Try to infer leading capitalized full name (2-3 words)
      const nameMatch = state.paragraph.trim().match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/);
      if (nameMatch) state.biodata.name = nameMatch[1];
    }

    if (ext.handles.length && !state.biodata.alias) state.biodata.alias = `@${ext.handles[0]}`;
    else if (!state.biodata.alias && state.dork.username) state.biodata.alias = state.dork.username;

    if (ext.orgs.length && !state.biodata.org) state.biodata.org = ext.orgs[0];
    else if (!state.biodata.org && state.dork.org) state.biodata.org = state.dork.org;

    if (ext.locations.length && !state.biodata.location) state.biodata.location = ext.locations.join(", ");
    if (ext.emails.length && !state.biodata.email) state.biodata.email = ext.emails[0];
    if (ext.phones.length && !state.biodata.phone) state.biodata.phone = ext.phones[0];
    if (ext.domains.length && !state.biodata.domain) state.biodata.domain = ext.domains[0];
    else if (!state.biodata.domain && state.dork.domain) state.biodata.domain = state.dork.domain;

    writeBiodataInputs();
    recomputeAll();
  }

  // ---------- 3. Biodata Visualization ----------
  function writeBiodataInputs() {
    el.bioName.value = state.biodata.name;
    el.bioAlias.value = state.biodata.alias;
    el.bioOrg.value = state.biodata.org;
    el.bioLocation.value = state.biodata.location;
    el.bioEmail.value = state.biodata.email;
    el.bioPhone.value = state.biodata.phone;
    el.bioDomain.value = state.biodata.domain;
  }

  function renderBiodataCard() {
    const name = state.biodata.name.trim() || state.dork.name.trim() || "Subjek Belum Dinamai";
    const org = state.biodata.org.trim() || "Peran / Organisasi belum terisi";

    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?";

    el.bioAvatar.textContent = initials;
    el.bioDisplayName.textContent = name;
    el.bioDisplayRole.textContent = org;

    const tags = [];
    if (state.biodata.alias) tags.push(state.biodata.alias);
    if (state.biodata.location) tags.push(state.biodata.location);
    if (state.extracted.domains.length > 1) tags.push(`${state.extracted.domains.length} Domain`);

    el.bioDisplayTags.innerHTML = tags
      .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
      .join("");
  }

  // ---------- 4. Machine Logic Engine ----------
  function evaluateMachineLogic() {
    const b = state.biodata;
    const ext = state.extracted;
    const rules = [];
    let score = 0;

    // Rule 1: Email <-> Domain Correlation
    const emailDomain = b.email.includes("@") ? b.email.split("@")[1].toLowerCase().trim() : "";
    const targetDomain = b.domain.toLowerCase().replace(/^https?:\/\//, "").split("/")[0].trim();
    if (emailDomain && targetDomain && (emailDomain === targetDomain || targetDomain.endsWith(emailDomain))) {
      score += 25;
      rules.push({
        id: "R1_DOMAIN_MATCH",
        title: "Korelasi Domain Email & Website",
        detail: `Domain email (${emailDomain}) cocok dengan domain target (${targetDomain}).`,
        passed: true,
        points: "+25",
      });
    } else {
      rules.push({
        id: "R1_DOMAIN_MATCH",
        title: "Korelasi Domain Email & Website",
        detail: "Belum ditemukan kecocokan domain email dan domain organisasi/website.",
        passed: false,
        points: "0",
      });
    }

    // Rule 2: Geo <-> Phone Consistency
    const isIndoPhone = /^(\+62|62|08)/.test(b.phone.trim());
    const isIndoLoc = /(jakarta|bandung|surabaya|yogyakarta|semarang|medan|makassar|bali|denpasar|indonesia|bekasi|tangerang|depok|bogor|malang|batam)/i.test(
      b.location
    );
    if (isIndoPhone && isIndoLoc) {
      score += 20;
      rules.push({
        id: "R2_GEO_PHONE",
        title: "Konsistensi Geografis & Kode Telepon",
        detail: `Nomor telepon (+62/08) konsisten dengan lokasi (${b.location}).`,
        passed: true,
        points: "+20",
      });
    } else if (b.phone && b.location) {
      score += 10;
      rules.push({
        id: "R2_GEO_PHONE",
        title: "Konsistensi Geografis & Kode Telepon",
        detail: "Lokasi dan nomor telepon tersedia, perlu verifikasi kode wilayah manual.",
        passed: true,
        points: "+10",
      });
    } else {
      rules.push({
        id: "R2_GEO_PHONE",
        title: "Konsistensi Geografis & Kode Telepon",
        detail: "Data lokasi atau nomor telepon belum lengkap untuk validasi geo.",
        passed: false,
        points: "0",
      });
    }

    // Rule 3: Cross-Platform Handle Reuse
    const cleanAlias = b.alias.replace(/^@/, "").toLowerCase().trim();
    const cleanDorkUser = state.dork.username.replace(/^@/, "").toLowerCase().trim();
    const handleInUrls = cleanAlias && ext.urls.some((u) => u.toLowerCase().includes(cleanAlias));
    if (cleanAlias && (handleInUrls || (cleanDorkUser && cleanDorkUser === cleanAlias))) {
      score += 20;
      rules.push({
        id: "R3_HANDLE_LINK",
        title: "Korelasi Handle Lintas Platform",
        detail: `Handle "@${cleanAlias}" terverifikasi lintas parameter/URL OSINT.`,
        passed: true,
        points: "+20",
      });
    } else {
      rules.push({
        id: "R3_HANDLE_LINK",
        title: "Korelasi Handle Lintas Platform",
        detail: "Belum ada pengulangan handle yang terdeteksi di URL atau query dork.",
        passed: false,
        points: "0",
      });
    }

    // Rule 4: Central Paragraph Corroboration
    const entityCount =
      ext.emails.length + ext.phones.length + ext.handles.length + ext.domains.length + ext.orgs.length + ext.locations.length;
    if (entityCount >= 3) {
      score += 20;
      rules.push({
        id: "R4_PARAGRAPH_DENSITY",
        title: "Kepadatan Entitas Central Paragraph",
        detail: `${entityCount} entitas terstruktur berhasil diekstrak dari narasi pusat.`,
        passed: true,
        points: "+20",
      });
    } else {
      rules.push({
        id: "R4_PARAGRAPH_DENSITY",
        title: "Kepadatan Entitas Central Paragraph",
        detail: `Baru ${entityCount} entitas terdeteksi di Central Paragraph (minimal 3 untuk koroborasi kuat).`,
        passed: false,
        points: "0",
      });
    }

    // Rule 5: Core Identity Completeness
    const filledFields = [b.name, b.org, b.location, b.email || b.phone].filter((v) => v.trim().length > 0).length;
    if (filledFields >= 4) {
      score += 15;
      rules.push({
        id: "R5_BIO_COMPLETENESS",
        title: "Kelengkapan Profil Biodata",
        detail: "Seluruh field inti biodata (Nama, Organisasi, Lokasi, Kontak) terisi.",
        passed: true,
        points: "+15",
      });
    } else {
      const partial = filledFields * 3;
      score += partial;
      rules.push({
        id: "R5_BIO_COMPLETENESS",
        title: "Kelengkapan Profil Biodata",
        detail: `${filledFields}/4 field inti biodata terisi.`,
        passed: false,
        points: `+${partial}`,
      });
    }

    score = Math.min(100, score);
    let summary = "Profil masih sangat minim; tambahkan parameter Google Dork dan narasi di Central Paragraph.";
    if (score >= 80) {
      summary = "Korelasi TINGGI: Identitas, kontak, dan jejak digital saling menguatkan secara logis.";
    } else if (score >= 50) {
      summary = "Korelasi SEDANG: Sebagian entitas terhubung, namun beberapa atribut masih perlu verifikasi silang.";
    } else if (score > 0) {
      summary = "Korelasi RENDAH: Data awal tersedia; lanjutkan penelusuran Google OSINT untuk memperkaya bukti.";
    }

    state.logic = { score, rules, summary };
    renderMachineLogic();
  }

  function renderMachineLogic() {
    const { score, rules, summary } = state.logic;
    el.logicScoreText.textContent = `${score} / 100`;
    el.logicScoreFill.style.width = `${score}%`;
    el.confidenceBadge.textContent = `Confidence: ${score}%`;
    el.logicSummary.textContent = summary;

    el.logicRulesList.innerHTML = rules
      .map(
        (r) => `
      <li class="logic-item ${r.passed ? "passed" : "warn"}">
        <div class="logic-item-head">
          <span>${escapeHtml(r.title)}</span>
          <span class="${r.passed ? "logic-status-ok" : "logic-status-warn"}">${escapeHtml(r.points)}</span>
        </div>
        <div class="muted">${escapeHtml(r.detail)}</div>
      </li>`
      )
      .join("");
  }

  // ---------- 5. Interactive Hub-and-Spoke Graph ----------
  const CATEGORY_COLORS = {
    central: "#38bdf8",
    identity: "#a78bfa",
    contact: "#fbbf24",
    social: "#f472b6",
    logic: "#34d399",
  };

  function buildGraphData() {
    const b = state.biodata;
    const ext = state.extracted;
    const nodes = [];
    const edges = [];

    const centralLabel = b.name.trim() || state.dork.name.trim() || "Central Subject";
    nodes.push({
      id: "central",
      label: centralLabel,
      sub: "Central Paragraph Hub",
      category: "central",
      r: 34,
      meta: {
        Tipe: "Central Subject",
        Narasi: state.paragraph ? `${state.paragraph.slice(0, 140)}...` : "Belum ada narasi.",
        Skor: `${state.logic.score}/100`,
      },
    });

    const addNode = (id, label, sub, category, meta) => {
      if (!label || !label.trim()) return;
      if (nodes.some((n) => n.id === id)) return;
      nodes.push({ id, label: label.trim(), sub, category, r: 22, meta });
      edges.push({ from: "central", to: id, isLogic: category === "logic" });
    };

    if (b.org) addNode("org", b.org, "Organisasi", "identity", { Tipe: "Organisasi", Nilai: b.org });
    if (b.location) addNode("loc", b.location, "Lokasi", "identity", { Tipe: "Lokasi", Nilai: b.location });
    if (b.email) addNode("email", b.email, "Email", "contact", { Tipe: "Email", Nilai: b.email });
    if (b.phone) addNode("phone", b.phone, "Telepon", "contact", { Tipe: "Telepon", Nilai: b.phone });
    if (b.domain) addNode("domain", b.domain, "Domain", "contact", { Tipe: "Domain", Nilai: b.domain });
    if (b.alias) addNode("alias", b.alias, "Handle", "social", { Tipe: "Handle / Alias", Nilai: b.alias });

    ext.domains.slice(1, 3).forEach((d, idx) => {
      addNode(`ext-dom-${idx}`, d, "Domain Terdeteksi", "contact", { Tipe: "Ekstrak Paragraf", Domain: d });
    });

    ext.handles.slice(1, 3).forEach((h, idx) => {
      addNode(`ext-h-${idx}`, `@${h}`, "Handle Terdeteksi", "social", { Tipe: "Ekstrak Paragraf", Handle: `@${h}` });
    });

    // Add passed Machine Logic nodes
    state.logic.rules
      .filter((r) => r.passed)
      .forEach((r) => {
        addNode(`logic-${r.id}`, r.id.replace(/^R\d_/, ""), `Logic (${r.points})`, "logic", {
          Aturan: r.title,
          Penjelasan: r.detail,
          Bobot: r.points,
        });
      });

    // Assign default radial coordinates for new nodes
    const cx = 400;
    const cy = 280;
    if (!state.graph.positions.central) {
      state.graph.positions.central = { x: cx, y: cy };
    }

    const satellites = nodes.filter((n) => n.id !== "central");
    satellites.forEach((n, idx) => {
      if (!state.graph.positions[n.id]) {
        const angle = (idx / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
        const radius = n.category === "logic" ? 205 : 165;
        state.graph.positions[n.id] = {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
        };
      }
    });

    state.graph.nodes = nodes;
    state.graph.edges = edges;
    renderGraph();
  }

  function recenterGraph() {
    state.graph.positions = { central: { x: 400, y: 280 } };
    const satellites = state.graph.nodes.filter((n) => n.id !== "central");
    satellites.forEach((n, idx) => {
      const angle = (idx / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = n.category === "logic" ? 205 : 165;
      state.graph.positions[n.id] = {
        x: 400 + Math.cos(angle) * radius,
        y: 280 + Math.sin(angle) * radius,
      };
    });
    renderGraph();
  }

  function renderGraph() {
    const filter = state.graph.filter;
    const visibleNodes = state.graph.nodes.filter(
      (n) => n.id === "central" || filter === "all" || n.category === filter
    );
    const visibleSet = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = state.graph.edges.filter((e) => visibleSet.has(e.from) && visibleSet.has(e.to));

    el.graphEdges.innerHTML = visibleEdges
      .map((e) => {
        const p1 = state.graph.positions[e.from];
        const p2 = state.graph.positions[e.to];
        return `<line class="graph-edge ${e.isLogic ? "logic-edge" : ""}" x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" />`;
      })
      .join("");

    el.graphNodes.innerHTML = visibleNodes
      .map((n) => {
        const pos = state.graph.positions[n.id];
        const color = CATEGORY_COLORS[n.category] || "#38bdf8";
        const isSelected = state.graph.selectedNodeId === n.id;
        const shortLabel = n.label.length > 20 ? `${n.label.slice(0, 18)}…` : n.label;
        const glow = n.id === "central" ? `<circle r="54" fill="url(#centralGlow)" />` : "";

        return `
        <g class="graph-node" data-node-id="${escapeHtml(n.id)}" transform="translate(${pos.x}, ${pos.y})">
          ${glow}
          <circle r="${n.r}" fill="#0f172a" stroke="${color}" stroke-width="${isSelected ? 3.5 : 2.2}" />
          <text y="-2">${escapeHtml(shortLabel)}</text>
          <text class="node-sub" y="12">${escapeHtml(n.sub)}</text>
        </g>`;
      })
      .join("");
  }

  function inspectNode(nodeId) {
    const node = state.graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    state.graph.selectedNodeId = nodeId;

    const details = Object.entries(node.meta || {})
      .map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v))}</div>`)
      .join("");

    el.nodeInspectorBody.innerHTML = `
      <div style="margin-bottom:4px;"><strong>${escapeHtml(node.label)}</strong> <span class="badge">${escapeHtml(node.sub)}</span></div>
      ${details}
    `;
    renderGraph();
  }

  // ---------- Drag & Drop on SVG Graph ----------
  let draggingNodeId = null;

  function getSvgPoint(evt) {
    const pt = el.graphSvg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    return pt.matrixTransform(el.graphSvg.getScreenCTM().inverse());
  }

  el.graphSvg.addEventListener("pointerdown", (evt) => {
    const group = evt.target.closest(".graph-node");
    if (!group) return;
    draggingNodeId = group.getAttribute("data-node-id");
    inspectNode(draggingNodeId);
    el.graphSvg.setPointerCapture(evt.pointerId);
  });

  el.graphSvg.addEventListener("pointermove", (evt) => {
    if (!draggingNodeId) return;
    const pt = getSvgPoint(evt);
    state.graph.positions[draggingNodeId] = {
      x: Math.max(45, Math.min(755, pt.x)),
      y: Math.max(40, Math.min(520, pt.y)),
    };
    renderGraph();
  });

  el.graphSvg.addEventListener("pointerup", (evt) => {
    if (draggingNodeId) {
      draggingNodeId = null;
      try {
        el.graphSvg.releasePointerCapture(evt.pointerId);
      } catch (_) {}
    }
  });

  // ---------- Unified Recompute ----------
  function recomputeAll() {
    buildGoogleDork();
    renderBiodataCard();
    evaluateMachineLogic();
    buildGraphData();
  }

  // ---------- Sample Case & Exports ----------
  function loadSampleCase() {
    state.dork = {
      name: "Raka Pratama",
      username: "rakapratama_sec",
      domain: "nusacyber.id",
      org: "PT Nusa Cyber Indonesia",
    };
    el.dorkName.value = state.dork.name;
    el.dorkUsername.value = state.dork.username;
    el.dorkDomain.value = state.dork.domain;
    el.dorkOrg.value = state.dork.org;

    state.paragraph =
      "Raka Pratama (@rakapratama_sec) merupakan peneliti keamanan siber di PT Nusa Cyber Indonesia yang berbasis di Jakarta. " +
      "Ia dapat dihubungi melalui email resmi raka@nusacyber.id atau telepon +62 812-9000-4411. " +
      "Jejak publiknya tercatat pada github.com/rakapratama_sec dan situs perusahaan nusacyber.id.";
    el.paragraph.value = state.paragraph;

    state.biodata = {
      name: "",
      alias: "",
      org: "",
      location: "",
      email: "",
      phone: "",
      domain: "",
    };
    state.graph.positions = {};
    syncParagraphToBiodata();
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      googleDorkQuery: buildGoogleDork(),
      centralParagraph: state.paragraph,
      biodata: state.biodata,
      extractedEntities: state.extracted,
      machineLogic: state.logic,
    };
    downloadFile("osint-biodata-dossier.json", JSON.stringify(payload, null, 2), "application/json");
  }

  function exportMarkdown() {
    const b = state.biodata;
    const md = [
      `# Laporan OSINT & Visualisasi Biodata`,
      `- **Tanggal Ekspor:** ${new Date().toLocaleString("id-ID")}`,
      `- **Skor Machine Logic:** ${state.logic.score} / 100`,
      `- **Google Dork Query:** \`${buildGoogleDork() || "-"}\``,
      ``,
      `## Central Paragraph`,
      state.paragraph || "_Kosong_",
      ``,
      `## Profil Biodata`,
      `- **Nama:** ${b.name || "-"}`,
      `- **Alias/Handle:** ${b.alias || "-"}`,
      `- **Organisasi:** ${b.org || "-"}`,
      `- **Lokasi:** ${b.location || "-"}`,
      `- **Email:** ${b.email || "-"}`,
      `- **Telepon:** ${b.phone || "-"}`,
      `- **Domain:** ${b.domain || "-"}`,
      ``,
      `## Evaluasi Machine Logic`,
      `> ${state.logic.summary}`,
      ``,
      ...state.logic.rules.map(
        (r) => `- **[${r.passed ? "PASS" : "WARN"} | ${r.points}] ${r.title}:** ${r.detail}`
      ),
    ].join("\n");

    downloadFile("osint-laporan-biodata.md", md, "text/markdown");
  }

  function resetAll() {
    state.dork = { name: "", username: "", domain: "", org: "" };
    state.paragraph = "";
    state.biodata = { name: "", alias: "", org: "", location: "", email: "", phone: "", domain: "" };
    state.extracted = { emails: [], phones: [], handles: [], domains: [], orgs: [], locations: [], urls: [] };
    state.graph.positions = {};
    state.graph.selectedNodeId = null;

    el.dorkName.value = "";
    el.dorkUsername.value = "";
    el.dorkDomain.value = "";
    el.dorkOrg.value = "";
    el.paragraph.value = "";
    writeBiodataInputs();
    renderExtractedEntities();
    el.nodeInspectorBody.textContent =
      "Klik salah satu node pada graph untuk melihat detail hubungan, sumber data, dan bobot logika.";
    recomputeAll();
  }

  // ---------- Event Listeners ----------
  [
    [el.dorkName, "name"],
    [el.dorkUsername, "username"],
    [el.dorkDomain, "domain"],
    [el.dorkOrg, "org"],
  ].forEach(([input, key]) => {
    input.addEventListener("input", () => {
      state.dork[key] = input.value;
      recomputeAll();
    });
  });

  el.dorkPresetBtns.addEventListener("click", (evt) => {
    const btn = evt.target.closest(".chip");
    if (!btn) return;
    el.dorkPresetBtns.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    state.preset = btn.dataset.preset;
    buildGoogleDork();
  });

  el.btnCopyDork.addEventListener("click", async () => {
    const q = buildGoogleDork();
    if (!q) return;
    try {
      await navigator.clipboard.writeText(q);
      el.btnCopyDork.textContent = "Tersalin!";
      setTimeout(() => (el.btnCopyDork.textContent = "Salin Query"), 1400);
    } catch (_) {}
  });

  el.paragraph.addEventListener("input", () => {
    state.paragraph = el.paragraph.value;
    extractEntitiesFromParagraph(state.paragraph);
    recomputeAll();
  });

  el.btnSyncParagraph.addEventListener("click", syncParagraphToBiodata);

  [
    [el.bioName, "name"],
    [el.bioAlias, "alias"],
    [el.bioOrg, "org"],
    [el.bioLocation, "location"],
    [el.bioEmail, "email"],
    [el.bioPhone, "phone"],
    [el.bioDomain, "domain"],
  ].forEach(([input, key]) => {
    input.addEventListener("input", () => {
      state.biodata[key] = input.value;
      recomputeAll();
    });
  });

  el.graphFilter.addEventListener("change", () => {
    state.graph.filter = el.graphFilter.value;
    renderGraph();
  });

  el.btnRecenterGraph.addEventListener("click", recenterGraph);
  el.btnLoadSample.addEventListener("click", loadSampleCase);
  el.btnExportJson.addEventListener("click", exportJson);
  el.btnExportMd.addEventListener("click", exportMarkdown);
  el.btnReset.addEventListener("click", resetAll);

  // ---------- Utils ----------
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---------- Init ----------
  loadSampleCase();
})();
