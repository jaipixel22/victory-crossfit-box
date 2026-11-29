(() => {
  const API_URL = window.VCF_API_URL || window.location.origin;
  const WOD_PAGE_SIZE = 10;

  let token = localStorage.getItem("vcf_token");
  let currentUser = null;
  let currentMembership = null;
  let wodSkip = 0;
  let wodHasMore = false;

  const $ = (id) => document.getElementById(id);

  function setVisible(element, visible) {
    element.hidden = !visible;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);
  }

  function normalizeError(data, status) {
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((item) => item.msg || String(item)).join("; ");
    }
    return `Error ${status}: no se pudo completar la solicitud.`;
  }

  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (token) headers.set("Authorization", `Bearer ${token}`);

    try {
      const response = await fetch(`${API_URL}${path}`, { ...options, headers });
      if (response.status === 401 && token) {
        logout();
        return { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };
      }

      const data = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) {
        return { ok: false, error: normalizeError(data, response.status) };
      }
      return { ok: true, data };
    } catch {
      return { ok: false, error: "No se pudo conectar con el servidor." };
    }
  }

  function showAlert(message, type = "error") {
    const alertBox = $("authAlert");
    alertBox.textContent = message;
    alertBox.className = `alert ${type === "success" ? "success" : "error"}`;
    setVisible(alertBox, true);
  }

  function showDashAlert(message, type = "error") {
    const alertBox = $("dashAlert");
    alertBox.textContent = message;
    alertBox.className = `alert ${type === "success" ? "success" : "error"}`;
    setVisible(alertBox, true);
  }

  function setBusy(button, busy) {
    button.disabled = busy;
    button.setAttribute("aria-busy", String(busy));
  }

  function formatDate(value) {
    if (!value) return "-";
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("es", { day: "2-digit", month: "short", year: "numeric" }).format(date);
  }

  function formatMoney(value) {
    return new Intl.NumberFormat("es", { style: "currency", currency: "USD" }).format(Number(value || 0));
  }

  function makeElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function toggleAuthMode() {
    const loginVisible = $("loginForm").hidden;
    setVisible($("loginForm"), loginVisible);
    setVisible($("registerForm"), !loginVisible);
    setVisible($("authAlert"), false);
  }

  async function handleRegister(event) {
    event.preventDefault();
    const button = event.submitter || $("registerForm").querySelector("button[type=submit]");
    setBusy(button, true);

    const email = $("regEmail").value.trim();
    const password = $("regPassword").value;
    const result = await apiFetch("/users/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre: $("regNombre").value.trim(),
        email,
        password,
      }),
    });

    if (!result.ok) {
      setBusy(button, false);
      return showAlert(result.error);
    }

    const loginResult = await apiFetch("/users/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: email, password }),
    });
    setBusy(button, false);

    if (loginResult.ok) {
      token = loginResult.data.access_token;
      localStorage.setItem("vcf_token", token);
      $("registerForm").reset();
      await showDashboard();
      return;
    }

    $("registerForm").reset();
    if ($("registerForm").hidden === false) toggleAuthMode();
    showAlert("Cuenta creada. Inicia sesión con tu correo y contraseña.", "success");
  }

  async function handleLogin(event) {
    event.preventDefault();
    const button = event.submitter || $("loginForm").querySelector("button[type=submit]");
    setBusy(button, true);

    const body = new URLSearchParams({
      username: $("loginEmail").value.trim(),
      password: $("loginPassword").value,
    });
    const result = await apiFetch("/users/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    setBusy(button, false);
    if (!result.ok) return showAlert(result.error);

    token = result.data.access_token;
    localStorage.setItem("vcf_token", token);
    $("loginForm").reset();
    await showDashboard();
  }

  function logout() {
    localStorage.removeItem("vcf_token");
    token = null;
    currentUser = null;
    currentMembership = null;
    location.reload();
  }

  async function showDashboard() {
    setVisible($("authScreen"), false);
    setVisible($("dashboardScreen"), true);
    setVisible($("bottomNav"), true);
    setVisible($("btnLogout"), true);
    setVisible($("dashAlert"), false);

    await Promise.allSettled([loadProfile(), loadWods(true), loadMembershipData()]);
  }

  async function loadProfile() {
    const result = await apiFetch("/users/me");
    if (!result.ok) return;

    currentUser = result.data;
    $("profNombre").textContent = currentUser.nombre;
    $("profEmail").textContent = currentUser.email;
    renderAccountStatus();
  }

  function renderAccountStatus() {
    const badge = $("profileStatus");
    if (!currentMembership) {
      badge.textContent = "Sin membresía activa";
      badge.className = "badge badge-red";
      return;
    }
    if (currentMembership.estado === "pendiente") {
      badge.textContent = "Pago en revisión";
      badge.className = "badge badge-warm";
      return;
    }
    badge.textContent = "Atleta al día";
    badge.className = "badge badge-green";
  }

  async function loadWods(reset = false) {
    if (reset) {
      wodSkip = 0;
      $("wodsContainer").replaceChildren(makeElement("p", "muted small", "Cargando entrenamientos..."));
    }

    const button = $("loadMoreWods");
    setBusy(button, true);
    const result = await apiFetch(`/wods/?skip=${wodSkip}&limit=${WOD_PAGE_SIZE}`);
    setBusy(button, false);

    const container = $("wodsContainer");
    if (!result.ok) {
      container.replaceChildren(makeElement("p", "alert error", result.error));
      setVisible(button, false);
      return;
    }

    const wods = Array.isArray(result.data) ? result.data : [];
    if (reset && wods.length === 0) {
      container.replaceChildren(makeElement("p", "muted small", "No hay WODs publicados aún."));
    }

    const fragment = document.createDocumentFragment();
    wods.forEach((wod) => {
      const card = makeElement("article", "wod-card");
      const head = makeElement("div", "wod-head");
      const info = makeElement("div");
      const type = makeElement("span", "badge badge-warm", wod.tipo);
      const title = makeElement("h3", "wod-title", wod.titulo);
      info.append(type, title);
      head.append(info, makeElement("span", "wod-date", formatDate(wod.fecha_programada)));
      card.append(head, makeElement("p", "wod-desc", wod.descripcion));
      fragment.append(card);
    });
    if (!reset || wods.length > 0) container.append(fragment);

    wodSkip += wods.length;
    wodHasMore = wods.length === WOD_PAGE_SIZE;
    setVisible(button, wodHasMore);
  }

  function renderMembershipCard(history) {
    const card = $("membershipStatusCard");
    card.replaceChildren();
    const main = makeElement("div", "status-main");
    const details = makeElement("div");
    const dot = makeElement("span", "status-dot");
    let title;
    let text;
    let badge;

    if (currentMembership && currentMembership.is_current) {
      dot.classList.add("active");
      title = makeElement("p", "status-title", "Plan activo");
      text = makeElement(
        "p",
        "status-text",
        `Vence: ${formatDate(currentMembership.fecha_fin)} · ${currentMembership.metodo_pago} · ${formatMoney(currentMembership.monto_pagado)}`,
      );
      badge = makeElement("span", "badge badge-green", "AL DÍA");
    } else if (history.some((item) => item.estado === "pendiente")) {
      dot.classList.add("pending");
      title = makeElement("p", "status-title", "Pago en revisión");
      text = makeElement("p", "status-text", "Tu pago fue reportado. Un administrador lo aprobará pronto.");
      badge = makeElement("span", "badge badge-warm", "PENDIENTE");
    } else {
      title = makeElement("p", "status-title", "Sin membresía activa");
      text = makeElement("p", "status-text", "Reporta tu pago abajo para activar tu plan.");
      badge = makeElement("span", "badge badge-red", "INACTIVO");
    }

    details.append(title, text);
    main.append(dot, details);
    card.append(main, badge);
    renderAccountStatus();
  }

  async function loadMembershipData() {
    const [plansResult, historyResult] = await Promise.all([
      apiFetch("/memberships/plans"),
      apiFetch("/memberships/my-history"),
    ]);

    if (plansResult.ok) {
      const select = $("planSelect");
      select.replaceChildren(new Option("Selecciona un plan...", ""));
      (Array.isArray(plansResult.data) ? plansResult.data : []).forEach((plan) => {
        select.add(new Option(
          `${plan.nombre} - ${formatMoney(plan.precio)} (${plan.duracion_dias} días)`,
          String(plan.id),
        ));
      });
    }

    if (!historyResult.ok) {
      $("membershipStatusCard").replaceChildren(
        makeElement("p", "alert error", historyResult.error),
      );
      return;
    }

    const history = Array.isArray(historyResult.data) ? historyResult.data : [];
    currentMembership = history.find((item) => item.is_current)
      || history.find((item) => item.estado === "pendiente")
      || null;
    renderMembershipCard(history);
  }

  async function handlePayment(event) {
    event.preventDefault();
    const button = event.submitter || $("payForm").querySelector("button[type=submit]");
    setBusy(button, true);

    const result = await apiFetch("/memberships/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plan_id: Number($("planSelect").value),
        metodo_pago: $("metodoPago").value,
        referencia: $("referenciaPago").value.trim() || null,
      }),
    });

    setBusy(button, false);
    if (!result.ok) return showDashAlert(result.error);

    $("referenciaPago").value = "";
    showDashAlert("Pago reportado. Queda pendiente de aprobación.", "success");
    await loadMembershipData();
  }

  function switchTab(tab) {
    ["wods", "membership", "profile"].forEach((name) => {
      const suffix = name.charAt(0).toUpperCase() + name.slice(1);
      const panel = $(`tab${suffix}`);
      const button = $(`nav${suffix}`);
      setVisible(panel, name === tab);
      button.setAttribute("aria-selected", String(name === tab));
    });
  }

  function init() {
    $("loginForm").addEventListener("submit", handleLogin);
    $("registerForm").addEventListener("submit", handleRegister);
    $("payForm").addEventListener("submit", handlePayment);
    $("showRegister").addEventListener("click", toggleAuthMode);
    $("showLogin").addEventListener("click", toggleAuthMode);
    $("btnLogout").addEventListener("click", logout);
    $("refreshWods").addEventListener("click", () => loadWods(true));
    $("loadMoreWods").addEventListener("click", () => loadWods(false));
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.tab));
    });

    if (token) showDashboard();
  }

  init();
})();
