const SUPABASE_URL = "https://glufuwoyxbyljnnthmbq.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdsdWZ1d295eGJ5bGpubnRobWJxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MTg4MjUsImV4cCI6MjEwNzI5NDgyNX0.Zi64NJ2qr07oZMCA8acwmD8f1fEP6NJN_DyO5IvrIUc";

const STORAGE_SESSION_KEY = "wishlist_ext_session";
const CLEAN_URL = SUPABASE_URL.replace(/\/$/, "");

function getStoredSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function saveSession(session) {
  localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
}

function clearSession() {
  localStorage.removeItem(STORAGE_SESSION_KEY);
}

async function getValidSession() {
  const fromChrome = await new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_SESSION_KEY], (res) => resolve(res[STORAGE_SESSION_KEY] || null));
  });

  const session = fromChrome || getStoredSession();
  if (!session || !session.access_token || !session.user?.id) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - nowSec > 60) {
    return session;
  }

  if (!session.refresh_token) {
    clearSession();
    chrome.storage.local.remove(STORAGE_SESSION_KEY);
    return null;
  }

  try {
    const res = await fetch(`${CLEAN_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });

    if (!res.ok) {
      clearSession();
      chrome.storage.local.remove(STORAGE_SESSION_KEY);
      return null;
    }

    const data = await res.json();
    const updated = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: data.user
    };
    saveSession(updated);
    chrome.storage.local.set({ [STORAGE_SESSION_KEY]: updated });
    return updated;
  } catch {
    return null;
  }
}

function showAuthView(errorMsg = "") {
  document.getElementById("authSection").style.display = "flex";
  document.getElementById("appSection").style.display = "none";
  document.getElementById("logoutBtn").style.display = "none";

  const errEl = document.getElementById("authError");
  if (errorMsg) {
    errEl.innerText = errorMsg;
    errEl.style.display = "block";
  } else {
    errEl.style.display = "none";
  }
}

async function showAppView(session) {
  document.getElementById("authSection").style.display = "none";
  document.getElementById("appSection").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-block";

  await loadLists(session);
  await extractCurrentTabData();
}

async function extractCurrentTabData() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    chrome.scripting.executeScript(
      {
        target: { tabId: tab.id },
        files: ["extract.js"]
      },
      (results) => {
        if (results && results[0] && results[0].result) {
          const data = results[0].result;
          document.getElementById("title").value = data.title || "";
          document.getElementById("price").value = data.price || "";
          document.getElementById("store").value = data.store || "";
          document.getElementById("image").value = data.image || "";
          document.getElementById("url").value = tab.url || "";
        }
      }
    );
  }
}

async function loadLists(session) {
  const select = document.getElementById("listSelect");
  if (!select) return;

  try {
    const userId = session.user.id;
    const headers = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json"
    };

    // Filtrer uniquement les listes du propriétaire connecté (non archivées)
    let response = await fetch(
      `${CLEAN_URL}/rest/v1/lists?select=id,name,position&owner_id=eq.${userId}&is_archived=eq.false&order=position.asc`,
      { method: "GET", headers }
    );

    // Fallback si la colonne position ou is_archived n'existe pas
    if (!response.ok) {
      response = await fetch(
        `${CLEAN_URL}/rest/v1/lists?select=id,name&owner_id=eq.${userId}&order=id.asc`,
        { method: "GET", headers }
      );
    }

    if (!response.ok) throw new Error(`Erreur HTTP: ${response.status}`);

    const lists = await response.json();
    const lastSavedListId = localStorage.getItem("last_selected_list_id");

    select.innerHTML = "";
    if (Array.isArray(lists) && lists.length > 0) {
      lists.forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l.id;
        opt.innerText = l.name;
        if (lastSavedListId && String(l.id) === String(lastSavedListId)) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    } else {
      select.innerHTML = '<option value="">Aucune liste disponible</option>';
    }
  } catch (err) {
    console.error("Erreur de récupération des listes :", err);
    select.innerHTML = '<option value="">Erreur de chargement</option>';
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  // Connexion
  document.getElementById("loginBtn")?.addEventListener("click", async () => {
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const loginBtn = document.getElementById("loginBtn");

    if (!email || !password) {
      return showAuthView("Veuillez saisir votre email et mot de passe.");
    }

    loginBtn.disabled = true;
    loginBtn.innerText = "Connexion...";

    try {
      const res = await fetch(`${CLEAN_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, password })
      });

      if (!res.ok) {
        showAuthView("Email ou mot de passe incorrect.");
        return;
      }

      const data = await res.json();
      const session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
        user: data.user
      };
      saveSession(session);
      await showAppView(session);
    } catch {
      showAuthView("Erreur réseau lors de la connexion.");
    } finally {
      loginBtn.disabled = false;
      loginBtn.innerText = "Se connecter";
    }
  });

  // Déconnexion
  document.getElementById("logoutBtn")?.addEventListener("click", () => {
    clearSession();
    showAuthView();
  });

  // Clic sur Enregistrer
  document.getElementById("addBtn")?.addEventListener("click", async () => {
    const statusEl = document.getElementById("status");
    const addBtn = document.getElementById("addBtn");

    const session = await getValidSession();
    if (!session) {
      showAuthView("Session expirée, veuillez vous reconnecter.");
      return;
    }

    const title = document.getElementById("title").value.trim();
    const price = document.getElementById("price").value.trim();
    const store = document.getElementById("store").value.trim();
    const image = document.getElementById("image").value.trim();
    const url = document.getElementById("url").value.trim();
    const comment = document.getElementById("comment").value.trim();
    const list_id = document.getElementById("listSelect").value;

    const quantityInput = document.getElementById("quantity");
    const quantity_requested = quantityInput ? parseInt(quantityInput.value) || 1 : 1;

    if (!title || !url || !list_id) {
      statusEl.innerText = "⚠️ Titre, URL et Liste obligatoires.";
      statusEl.style.color = "#ef4444";
      return;
    }

    localStorage.setItem("last_selected_list_id", list_id);

    statusEl.innerText = "⏳ Enregistrement...";
    statusEl.style.color = "#6366f1";
    addBtn.disabled = true;

    try {
      const headers = {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`
      };

      // Vérification des doublons
      const checkRes = await fetch(
        `${CLEAN_URL}/rest/v1/products?list_id=eq.${list_id}&url=eq.${encodeURIComponent(url)}`,
        { method: "GET", headers }
      );
      const existing = await checkRes.json();

      if (existing && existing.length > 0) {
        statusEl.innerText = "⚠️ Article déjà présent dans cette liste !";
        statusEl.style.color = "#f59e0b";
        addBtn.disabled = false;
        return;
      }

      // Insertion du produit
      const insertRes = await fetch(`${CLEAN_URL}/rest/v1/products`, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          title,
          url,
          image_url: image || "https://via.placeholder.com/300",
          store_name: store || "Boutique",
          price: price || "Non renseigné",
          comment: comment || "",
          quantity_requested,
          list_id: parseInt(list_id),
          is_bought: false,
          bought_by_list: []
        })
      });

      if (!insertRes.ok) {
        throw new Error(`Erreur HTTP: ${insertRes.status}`);
      }

      statusEl.innerText = "✅ Ajout terminé !";
      statusEl.style.color = "#059669";

      setTimeout(() => {
        statusEl.innerText = "";
        addBtn.disabled = false;
      }, 3000);
    } catch (err) {
      console.error("Erreur lors de l'enregistrement :", err);
      statusEl.innerText = "❌ Erreur lors de l'enregistrement.";
      statusEl.style.color = "#ef4444";
      addBtn.disabled = false;
    }
  });

  // Vérification de la session au démarrage
  const session = await getValidSession();
  if (session) {
    await showAppView(session);
  } else {
    showAuthView();
  }
});
