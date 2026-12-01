(() => {
  const API_URL = window.VCF_API_URL || window.location.origin;
  const WOD_PAGE_SIZE = 10;
  const ADMIN_PAGE_SIZE = 100;
  const PAYMENT_POLL_MS = 15000;
  const THEME_KEY = "vcf_theme";

  let token = localStorage.getItem("vcf_token");
  let currentUser = null;
  let currentMembership = null;
  let wodSkip = 0;
  let wodHasMore = false;
  let isAdmin = false;
  let adminUsers = [];
  let dashAlertTimer = null;
  let dashAlertExitTimer = null;
  let paymentPollTimer = null;
  let pendingPaymentsLoading = false;
  const storedTheme = localStorage.getItem(THEME_KEY);
  let themeMode = ["dark", "light", "auto"].includes(storedTheme) ? storedTheme : "auto";
  const themeQuery = window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: light)")
    : null;

  const $ = (id) => document.getElementById(id);

  function setVisible(element, visible) {
    if (element) element.hidden = !visible;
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

  function hideDashAlert(immediate = false) {
    const alertBox = $("dashAlert");
    clearTimeout(dashAlertTimer);
    clearTimeout(dashAlertExitTimer);
    if (!alertBox || alertBox.hidden) return;

    if (immediate) {
      alertBox.classList.remove("is-leaving", "alert-pop");
      setVisible(alertBox, false);
      return;
    }

    alertBox.classList.add("is-leaving");
    dashAlertExitTimer = setTimeout(() => {
      alertBox.classList.remove("is-leaving", "alert-pop");
      setVisible(alertBox, false);
    }, 220);
  }

  function showDashAlert(message, type = "error", duration = 2000) {
    const alertBox = $("dashAlert");
    clearTimeout(dashAlertTimer);
    clearTimeout(dashAlertExitTimer);

    alertBox.classList.remove("is-leaving", "alert-pop");
    alertBox.textContent = message;
    alertBox.className = `alert alert-pop ${type === "success" ? "success" : "error"}`;
    setVisible(alertBox, true);
    void alertBox.offsetWidth;
    dashAlertTimer = setTimeout(() => hideDashAlert(), duration);
  }

  function applyTheme() {
    const theme = themeMode === "auto" ? (themeQuery?.matches ? "light" : "dark") : themeMode;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      theme === "light" ? "#F2F2F2" : "#0B0B0D",
    );

    document.querySelectorAll("[data-theme-mode]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.themeMode === themeMode));
    });
    const labels = { dark: "oscuro", light: "claro", auto: "automático" };
    $("themeLabel").textContent = `Tema: ${labels[themeMode]}`;
  }

  function setThemeMode(mode) {
    if (!["dark", "light", "auto"].includes(mode)) return;
    themeMode = mode;
    localStorage.setItem(THEME_KEY, mode);
    applyTheme();
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
    button.setAttribute("aria-busy", String(busy));
  }

  function pressFeedback(button) {
    button.classList.remove("is-pressed");
    void button.offsetWidth;
    button.classList.add("is-pressed");
  }

  function openMenu() {
    setVisible($("menuOverlay"), true);
    setVisible($("sideMenu"), true);
    $("btnMenu").setAttribute("aria-expanded", "true");
    $("btnMenu").setAttribute("aria-label", "Cerrar menú");
  }

  function closeMenu() {
    setVisible($("menuOverlay"), false);
    setVisible($("sideMenu"), false);
    $("btnMenu").setAttribute("aria-expanded", "false");
    $("btnMenu").setAttribute("aria-label", "Abrir menú");
  }

  function toggleMenu() {
    if ($("sideMenu").hidden) openMenu();
    else closeMenu();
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

  function actionButton(className, text, handler) {
    const button = makeElement("button", className, text);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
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
    stopPaymentPolling();
    localStorage.removeItem("vcf_token");
    token = null;
    currentUser = null;
    currentMembership = null;
    isAdmin = false;
    adminUsers = [];
    location.reload();
  }

  async function showDashboard() {
    closeMenu();
    setVisible($("authScreen"), false);
    setVisible($("dashboardScreen"), true);
    setVisible($("bottomNav"), true);
    setVisible($("btnLogout"), true);
    setVisible($("btnMenu"), true);
    setVisible($("brandMark"), true);
    hideDashAlert(true);

    await Promise.allSettled([loadProfile(), loadWods(true), loadMembershipData()]);
    if (isAdmin) {
      await loadAdminData();
      startPaymentPolling();
    } else {
      stopPaymentPolling();
    }
  }

  async function loadProfile() {
    const result = await apiFetch("/users/me");
    if (!result.ok) return;

    currentUser = result.data;
    isAdmin = Boolean(currentUser.is_admin);
    $("profNombre").textContent = currentUser.nombre;
    $("profEmail").textContent = currentUser.email;
    $("menuUser").textContent = `${currentUser.nombre} · ${currentUser.email}`;
    renderAdminVisibility();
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

  function renderAdminVisibility() {
    ["adminWodPanel", "adminPaymentPanel", "adminPlanPanel", "adminUserPanel"].forEach((id) => {
      setVisible($(id), isAdmin);
    });
    ["menuAthletes", "navAthletes"].forEach((id) => setVisible($(id), isAdmin));
    $("bottomNav").classList.toggle("is-admin", isAdmin);
    setVisible($("profileRole"), isAdmin);
    if (!isAdmin && !$("tabAthletes").hidden) switchTab("wods");
  }

  async function loadAdminData() {
    await loadAdminUsers();
    await Promise.allSettled([loadAdminWods(), loadAdminPlans(), loadPendingPayments(), loadAthletes()]);
  }

  function stopPaymentPolling() {
    clearInterval(paymentPollTimer);
    paymentPollTimer = null;
  }

  function startPaymentPolling() {
    stopPaymentPolling();
    if (!isAdmin) return;
    paymentPollTimer = setInterval(() => {
      if (document.hidden || !isAdmin) return;
      loadPendingPayments();
      if (!$("tabAthletes").hidden) loadAthletes();
    }, PAYMENT_POLL_MS);
  }

  async function refreshPendingPayments(button = null) {
    if (!isAdmin) return;
    setBusy(button, true);
    try {
      await loadAdminUsers();
      if (await loadPendingPayments()) {
        showDashAlert("Pagos pendientes actualizados.", "success");
      }
    } finally {
      setBusy(button, false);
    }
  }

  async function loadAthletes() {
    const result = await apiFetch("/memberships/athletes");
    const list = $("athleteList");
    const summary = $("athleteSummary");

    if (!result.ok) {
      list.replaceChildren(makeElement("p", "alert error", result.error));
      summary.textContent = "No se pudieron cargar los atletas.";
      return;
    }

    const athletes = Array.isArray(result.data) ? result.data : [];
    const owing = athletes.filter((athlete) => athlete.debe_mensualidad).length;
    const totalLabel = athletes.length === 1 ? "1 atleta registrado" : `${athletes.length} atletas registrados`;
    const owingLabel = owing === 1 ? "1 debe mensualidad" : `${owing} deben mensualidad`;
    summary.textContent = `${totalLabel} · ${owingLabel}`;

    list.replaceChildren();
    if (athletes.length === 0) {
      list.append(makeElement("p", "muted small", "No hay atletas registrados."));
      return;
    }

    const fragment = document.createDocumentFragment();
    athletes.forEach((athlete) => {
      const row = makeElement("div", "admin-row");
      const main = makeElement("div", "admin-title");
      const flags = [athlete.is_admin ? "Admin" : null, athlete.is_active ? null : "Inactivo"].filter(Boolean);
      main.append(
        makeElement("span", "", athlete.nombre),
        makeElement("span", "admin-meta", `${athlete.email}${flags.length ? ` · ${flags.join(" · ")}` : ""}`),
      );

      const status = makeElement("div", "athlete-status");
      let badgeClass = "badge badge-red";
      let badgeText = "Debe mensualidad";
      let detail = "Sin membresía registrada";

      if (athlete.estado_membresia === "activo") {
        badgeClass = "badge badge-green";
        badgeText = "Al día";
        const days = athlete.dias_restantes;
        const daysText = days === 0 ? "Vence hoy" : `${days} día${days === 1 ? "" : "s"}`;
        detail = `${athlete.plan || "Plan"} · Vence ${formatDate(athlete.fecha_fin)} · ${daysText}`;
      } else if (athlete.estado_membresia === "pendiente") {
        badgeClass = "badge badge-warm";
        badgeText = "Pago en revisión";
        detail = `${athlete.plan || "Plan"} · Reportado`;
      } else if (athlete.estado_membresia === "vencido") {
        badgeText = "Mensualidad vencida";
        const days = Math.abs(athlete.dias_restantes || 0);
        detail = `${athlete.plan || "Plan"} · Venció ${formatDate(athlete.fecha_fin)} · ${days} día${days === 1 ? "" : "s"}`;
      }

      status.append(makeElement("span", badgeClass, badgeText), makeElement("span", "admin-meta", detail));
      row.append(main, status);
      fragment.append(row);
    });
    list.append(fragment);
  }

  async function loadAdminUsers() {
    const result = await apiFetch("/users/");
    if (!result.ok) return;

    adminUsers = Array.isArray(result.data) ? result.data : [];
    const select = $("adminUserSelect");
    select.replaceChildren(new Option("Selecciona un usuario...", ""));
    adminUsers.forEach((user) => {
      select.add(new Option(`${user.nombre} · ${user.email}`, String(user.id)));
    });
    renderAdminUserList();
  }

  function renderAdminUserList() {
    const list = $("adminUserList");
    list.replaceChildren();

    if (adminUsers.length === 0) {
      list.append(makeElement("p", "muted small", "No hay usuarios registrados."));
      return;
    }

    const fragment = document.createDocumentFragment();
    adminUsers.forEach((user) => {
      const row = makeElement("div", "admin-row");
      const main = makeElement("div", "admin-title");
      main.append(
        makeElement("span", "", `${user.nombre} · ${user.email}`),
        makeElement("span", "admin-meta", user.is_admin ? "Administrador" : "Atleta"),
      );

      const actions = makeElement("div", "admin-actions");
      if (!user.is_admin) {
        actions.append(actionButton("btn btn-chip btn-small", "Dar admin", () => setAdminRole(user.id, true)));
      } else {
        const revoke = actionButton("btn btn-ghost btn-small", "Quitar admin", () => setAdminRole(user.id, false));
        if (currentUser && user.id === currentUser.id) {
          revoke.disabled = true;
          revoke.title = "No puedes quitarte tu propio permiso de administrador";
        }
        actions.append(revoke);
      }

      row.append(main, actions);
      fragment.append(row);
    });
    list.append(fragment);
  }

  async function setAdminRole(userId, grant) {
    const result = await apiFetch(`/users/${userId}/admin`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_admin: grant }),
    });
    if (!result.ok) return showDashAlert(result.error);

    showDashAlert(grant ? "Permiso de administrador concedido." : "Permiso retirado.", "success");
    await Promise.all([loadAdminUsers(), loadProfile()]);
  }

  async function loadAdminWods() {
    const result = await apiFetch(`/wods/?skip=0&limit=${ADMIN_PAGE_SIZE}`);
    const list = $("adminWodList");

    if (!result.ok) {
      list.replaceChildren(makeElement("p", "alert error", result.error));
      return;
    }

    const wods = Array.isArray(result.data) ? result.data : [];
    list.replaceChildren();
    if (wods.length === 0) {
      list.append(makeElement("p", "muted small", "No hay WODs para administrar."));
      return;
    }

    const fragment = document.createDocumentFragment();
    wods.forEach((wod) => {
      const row = makeElement("div", "admin-row");
      const main = makeElement("div", "admin-title");
      main.append(
        makeElement("span", "", `${wod.titulo} · ${wod.tipo}`),
        makeElement(
          "span",
          "admin-meta",
          `${formatDate(wod.fecha_programada)}${wod.is_pinned ? " · Anclado" : ""}`,
        ),
      );

      const actions = makeElement("div", "admin-actions");
      actions.append(
        actionButton(
          wod.is_pinned ? "btn btn-chip btn-small" : "btn btn-ghost btn-small",
          wod.is_pinned ? "Desanclar" : "Anclar",
          () => handleWodPin(wod),
        ),
        actionButton("btn btn-chip btn-small", "Editar", () => fillWodForm(wod)),
        actionButton("btn btn-danger btn-small", "Eliminar", () => handleWodDelete(wod.id)),
      );

      row.append(main, actions);
      fragment.append(row);
    });
    list.append(fragment);
  }

  function fillWodForm(wod) {
    $("wodId").value = String(wod.id);
    $("wodTitulo").value = wod.titulo;
    $("wodTipo").value = wod.tipo;
    $("wodFecha").value = wod.fecha_programada;
    $("wodDescripcion").value = wod.descripcion;
    $("wodSubmit").textContent = "Guardar cambios";
    setVisible($("wodCancel"), true);
    $("adminWodPanel").open = true;
    $("wodTitulo").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetWodForm() {
    $("wodForm").reset();
    $("wodId").value = "";
    $("wodFecha").value = new Date().toISOString().slice(0, 10);
    $("wodSubmit").textContent = "Publicar WOD";
    setVisible($("wodCancel"), false);
  }

  async function handleWodSubmit(event) {
    event.preventDefault();
    const button = event.submitter || $("wodSubmit");
    setBusy(button, true);

    const wodId = $("wodId").value;
    const payload = {
      titulo: $("wodTitulo").value.trim(),
      tipo: $("wodTipo").value.trim(),
      descripcion: $("wodDescripcion").value.trim(),
      fecha_programada: $("wodFecha").value,
    };
    const result = await apiFetch(wodId ? `/wods/${wodId}` : "/wods/", {
      method: wodId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(button, false);

    if (!result.ok) return showDashAlert(result.error);
    resetWodForm();
    showDashAlert(wodId ? "WOD actualizado." : "WOD publicado.", "success");
    await Promise.all([loadWods(true), loadAdminWods()]);
  }

  async function handleWodDelete(wodId) {
    if (!confirm("¿Eliminar este WOD?")) return;

    const result = await apiFetch(`/wods/${wodId}`, { method: "DELETE" });
    if (!result.ok) return showDashAlert(result.error);

    showDashAlert("WOD eliminado.", "success");
    await Promise.all([loadWods(true), loadAdminWods()]);
  }

  async function handleWodPin(wod) {
    const result = await apiFetch(`/wods/${wod.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_pinned: !wod.is_pinned }),
    });
    if (!result.ok) return showDashAlert(result.error);

    showDashAlert(wod.is_pinned ? "WOD desanclado." : "WOD anclado al inicio.", "success");
    await Promise.all([loadWods(true), loadAdminWods()]);
  }

  async function loadAdminPlans() {
    const result = await apiFetch("/memberships/plans/admin");
    const list = $("adminPlanList");

    if (!result.ok) {
      list.replaceChildren(makeElement("p", "alert error", result.error));
      return;
    }

    const plans = Array.isArray(result.data) ? result.data : [];
    list.replaceChildren();
    if (plans.length === 0) {
      list.append(makeElement("p", "muted small", "No hay planes para administrar."));
      return;
    }

    const fragment = document.createDocumentFragment();
    plans.forEach((plan) => {
      const row = makeElement("div", "admin-row");
      const main = makeElement("div", "admin-title");
      main.append(
        makeElement("span", "", `${plan.nombre} · ${formatMoney(plan.precio)} · ${plan.duracion_dias} días`),
        makeElement("span", "admin-meta", plan.is_active ? "Activo" : "Inactivo"),
      );

      const actions = makeElement("div", "admin-actions");
      actions.append(actionButton("btn btn-chip btn-small", "Editar", () => fillPlanForm(plan)));
      row.append(main, actions);
      fragment.append(row);
    });
    list.append(fragment);
  }

  function fillPlanForm(plan) {
    $("planId").value = String(plan.id);
    $("planNombre").value = plan.nombre;
    $("planPrecio").value = String(plan.precio);
    $("planDuracion").value = String(plan.duracion_dias);
    $("planDescripcion").value = plan.descripcion || "";
    $("planActivo").checked = Boolean(plan.is_active);
    $("planSubmit").textContent = "Guardar cambios";
    setVisible($("planCancel"), true);
    $("adminPlanPanel").open = true;
    $("planNombre").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetPlanForm() {
    $("planForm").reset();
    $("planId").value = "";
    $("planActivo").checked = true;
    $("planSubmit").textContent = "Crear plan";
    setVisible($("planCancel"), false);
  }

  async function handlePlanSubmit(event) {
    event.preventDefault();
    const button = event.submitter || $("planSubmit");
    setBusy(button, true);

    const planId = $("planId").value;
    const payload = {
      nombre: $("planNombre").value.trim(),
      precio: Number($("planPrecio").value),
      duracion_dias: Number($("planDuracion").value),
      descripcion: $("planDescripcion").value.trim() || null,
      is_active: $("planActivo").checked,
    };
    const result = await apiFetch(planId ? `/memberships/plans/${planId}` : "/memberships/plans", {
      method: planId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(button, false);

    if (!result.ok) return showDashAlert(result.error);
    resetPlanForm();
    showDashAlert(planId ? "Plan actualizado." : "Plan creado.", "success");
    await Promise.all([loadAdminPlans(), loadMembershipData()]);
  }

  async function loadPendingPayments() {
    if (pendingPaymentsLoading) return false;
    pendingPaymentsLoading = true;
    const list = $("pendingPayments");

    try {
      const result = await apiFetch("/memberships/payments/pending");

      if (!result.ok) {
        list.replaceChildren(makeElement("p", "alert error", result.error));
        return false;
      }

      const payments = Array.isArray(result.data) ? result.data : [];
      list.replaceChildren();
      if (payments.length === 0) {
        list.append(makeElement("p", "muted small", "No hay pagos pendientes."));
        return true;
      }

      const fragment = document.createDocumentFragment();
      payments.forEach((payment) => {
        const user = adminUsers.find((item) => item.id === payment.user_id);
        const row = makeElement("div", "admin-row");
        const main = makeElement("div", "admin-title");
        main.append(
          makeElement("span", "", `${user ? user.email : `Usuario #${payment.user_id}`} · ${formatMoney(payment.monto_pagado)}`),
          makeElement(
            "span",
            "admin-meta",
            `${payment.metodo_pago} · ${formatDate(payment.fecha_inicio)} - ${formatDate(payment.fecha_fin)}${payment.referencia ? ` · Ref. ${payment.referencia}` : ""}`,
          ),
        );

        const actions = makeElement("div", "admin-actions");
        actions.append(
          actionButton("btn btn-chip btn-small", "Aprobar", () => handlePaymentDecision(payment.id, "approve")),
          actionButton("btn btn-danger btn-small", "Rechazar", () => handlePaymentDecision(payment.id, "reject")),
        );

        row.append(main, actions);
        fragment.append(row);
      });
      list.append(fragment);
      return true;
    } finally {
      pendingPaymentsLoading = false;
    }
  }

  async function handlePaymentDecision(paymentId, decision) {
    const result = await apiFetch(`/memberships/payments/${paymentId}/${decision}`, {
      method: "PATCH",
    });
    if (!result.ok) return showDashAlert(result.error);

    showDashAlert(decision === "approve" ? "Pago aprobado." : "Pago rechazado.", "success");
    await Promise.all([loadPendingPayments(), loadMembershipData()]);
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
      wodSkip = 0;
      wodHasMore = false;
      setVisible(button, false);
      return;
    }

    const fragment = document.createDocumentFragment();
    wods.forEach((wod) => {
      const card = makeElement("article", `wod-card${wod.is_pinned ? " is-pinned" : ""}`);
      const head = makeElement("div", "wod-head");
      const info = makeElement("div");
      const type = makeElement("span", "badge badge-warm", wod.tipo);
      const title = makeElement("h3", "wod-title", wod.titulo);
      info.append(type, title);
      if (wod.is_pinned) info.append(makeElement("span", "badge badge-pin", "Anclado"));
      head.append(info, makeElement("span", "wod-date", formatDate(wod.fecha_programada)));
      card.append(head, makeElement("p", "wod-desc", wod.descripcion));
      fragment.append(card);
    });
    if (reset) container.replaceChildren(fragment);
    else container.append(fragment);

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
      const plans = Array.isArray(plansResult.data) ? plansResult.data : [];
      select.replaceChildren(new Option("Selecciona un plan...", ""));
      plans.forEach((plan) => {
        select.add(new Option(
          `${plan.nombre} - ${formatMoney(plan.precio)} (${plan.duracion_dias} días)`,
          String(plan.id),
        ));
      });
      select.disabled = plans.length === 0;
      $("paySubmit").disabled = plans.length === 0;
      setVisible($("payPlanHint"), plans.length === 0);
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
    const planId = Number($("planSelect").value);
    if (!planId) return showDashAlert("Selecciona un plan activo para reportar tu pago.");

    const button = event.submitter || $("payForm").querySelector("button[type=submit]");
    setBusy(button, true);

    const result = await apiFetch("/memberships/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plan_id: planId,
        metodo_pago: $("metodoPago").value,
        referencia: $("referenciaPago").value.trim() || null,
      }),
    });

    setBusy(button, false);
    if (!result.ok) return showDashAlert(result.error);

    $("referenciaPago").value = "";
    showDashAlert("Pago reportado. Queda pendiente de aprobación.", "success");
    await loadMembershipData();
    if (isAdmin) await loadPendingPayments();
  }

  function switchTab(tab) {
    ["wods", "membership", "athletes", "location", "profile"].forEach((name) => {
      const suffix = name.charAt(0).toUpperCase() + name.slice(1);
      const panel = $(`tab${suffix}`);
      const button = $(`nav${suffix}`);
      const menuButton = $(`menu${suffix}`);
      setVisible(panel, name === tab);
      button.setAttribute("aria-selected", String(name === tab));
      if (menuButton) menuButton.setAttribute("aria-selected", String(name === tab));
    });
    closeMenu();
    if (tab === "membership" && isAdmin) loadPendingPayments();
    if (tab === "athletes" && isAdmin) loadAthletes();
  }

  function selectedAdminUserId() {
    const userId = Number($("adminUserSelect").value);
    if (!userId) {
      showDashAlert("Selecciona un usuario de la lista.");
      return null;
    }
    return userId;
  }

  function init() {
    document.addEventListener("pointerdown", (event) => {
      const button = event.target.closest?.("button");
      if (button && !button.disabled) pressFeedback(button);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") return closeMenu();
      if (event.key !== "Enter" && event.key !== " ") return;
      const button = event.target.closest?.("button");
      if (button && !button.disabled) pressFeedback(button);
    });
    document.addEventListener("animationend", (event) => {
      if (event.animationName === "button-pulse") {
        event.target.classList.remove("is-pressed");
      }
    });

    document.addEventListener("click", (event) => {
      const chip = event.target.closest?.("[data-theme-mode]");
      if (chip) setThemeMode(chip.dataset.themeMode);
    });
    if (themeQuery) {
      if (themeQuery.addEventListener) {
        themeQuery.addEventListener("change", () => {
          if (themeMode === "auto") applyTheme();
        });
      } else {
        themeQuery.addListener(() => {
          if (themeMode === "auto") applyTheme();
        });
      }
    }
    applyTheme();

    $("loginForm").addEventListener("submit", handleLogin);
    $("registerForm").addEventListener("submit", handleRegister);
    $("payForm").addEventListener("submit", handlePayment);
    $("wodForm").addEventListener("submit", handleWodSubmit);
    $("planForm").addEventListener("submit", handlePlanSubmit);
    $("wodCancel").addEventListener("click", resetWodForm);
    $("planCancel").addEventListener("click", resetPlanForm);
    $("grantAdminBtn").addEventListener("click", () => {
      const userId = selectedAdminUserId();
      if (userId) setAdminRole(userId, true);
    });
    $("revokeAdminBtn").addEventListener("click", () => {
      const userId = selectedAdminUserId();
      if (userId) setAdminRole(userId, false);
    });
    $("showRegister").addEventListener("click", toggleAuthMode);
    $("showLogin").addEventListener("click", toggleAuthMode);
    $("btnMenu").addEventListener("click", toggleMenu);
    $("menuOverlay").addEventListener("click", closeMenu);
    $("btnLogout").addEventListener("click", logout);
    $("menuLogout").addEventListener("click", logout);
    $("refreshWods").addEventListener("click", () => loadWods(true));
    $("loadMoreWods").addEventListener("click", () => loadWods(false));
    $("refreshPayments").addEventListener("click", (event) => {
      refreshPendingPayments(event.currentTarget);
    });
    $("refreshAthletes").addEventListener("click", (event) => {
      const button = event.currentTarget;
      setBusy(button, true);
      loadAthletes().finally(() => setBusy(button, false));
    });
    $("adminPaymentPanel").addEventListener("toggle", () => {
      if ($("adminPaymentPanel").open && isAdmin) loadPendingPayments();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || !isAdmin) return;
      loadPendingPayments();
      if (!$("tabAthletes").hidden) loadAthletes();
    });
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.tab));
    });

    resetWodForm();
    resetPlanForm();
    if (token) showDashboard();
  }

  init();
})();
