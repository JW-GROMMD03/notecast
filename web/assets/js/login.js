// web/assets/js/login.js
import { apiFetch, cacheUser } from "./api.js";
import { wireVisibilityToggle } from "./password-utils.js";

const el = (id) => document.getElementById(id);

wireVisibilityToggle(el("password"), el("toggleBtn"));

// Determine where to send the user after a successful login (relative paths only)
function getRedirectUrl() {
  const urlParams = new URLSearchParams(window.location.search);
  const redirect = urlParams.get("redirect");
  if (redirect && redirect.startsWith("/") && !redirect.startsWith("//")) {
    return redirect;
  }
  return "/dashboard";
}

function showFormError(message) {
  const errorEl = el("formError");
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.classList.remove("hidden");
}

function clearFormError() {
  const errorEl = el("formError");
  if (!errorEl) return;
  errorEl.textContent = "";
  errorEl.classList.add("hidden");
}

// Helper function to process tokens and send to backend
async function handleOAuthTokens(accessToken, refreshToken, expiresIn) {
  const submitBtn = el("submitBtn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="spinner"></span>Securing session…`;
  }

  try {
    const data = await apiFetch("/auth/oauth-callback", {
      method: "POST",
      body: JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: Number.parseInt(expiresIn, 10) || 3600
      })
    });
    cacheUser({ display_name: data.display_name, email: data.email, plan: data.plan });
    window.location.href = getRedirectUrl();
  } catch (err) {
    console.error("OAuth callback error:", err);
    showFormError(err?.message || "Google sign-in failed to sync session. Please try again.");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign in";
    }
  }
}

// 1. Initialization logic wrapped in a function
async function checkAuthOnLoad() {
  const hashParams = new URLSearchParams(window.location.hash.substring(1));
  const queryParams = new URLSearchParams(window.location.search);

  const accessToken = hashParams.get("access_token") || queryParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token") || queryParams.get("refresh_token");
  const expiresIn = hashParams.get("expires_in") || queryParams.get("expires_in") || 3600;

  if (accessToken && refreshToken) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    await handleOAuthTokens(accessToken, refreshToken, expiresIn);
    return;
  }

  // Check if Supabase stored a session client-side
  const supabaseSessionKey = Object.keys(localStorage).find((key) =>
    key.includes("supabase.auth.token")
  );

  if (supabaseSessionKey) {
    try {
      const sessionData = JSON.parse(localStorage.getItem(supabaseSessionKey) || "null");
      const token = sessionData?.access_token;
      const refresh = sessionData?.refresh_token;

      if (token && refresh) {
        localStorage.removeItem(supabaseSessionKey);
        await handleOAuthTokens(token, refresh, 3600);
        return;
      }
    } catch {
      // Ignore parse errors
    }
  }

  // Standard Session Check
  try {
    const user = await apiFetch("/auth/me");
    cacheUser(user);
    window.location.href = getRedirectUrl();
  } catch {
    /* not signed in — show the form as normal */
  }
}

checkAuthOnLoad();

// 2. Google Sign In Initialization
el("googleBtn")?.addEventListener("click", async () => {
  clearFormError();
  try {
    const currentParams = window.location.search;
    const redirectUrl = encodeURIComponent(window.location.origin + "/login" + currentParams);

    const data = await apiFetch(`/auth/google-url?redirect_to=${redirectUrl}`);
    if (!data?.url) {
      throw new Error("Missing Google OAuth redirect URL.");
    }
    window.location.href = data.url;
  } catch (err) {
    console.error("Google sign-in init error:", err);
    showFormError(err?.message || "Could not initialize Google Sign-in.");
  }
});

// 3. Standard Email/Password Login
el("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = el("submitBtn");
  clearFormError();
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="spinner"></span>Signing in…`;
  }

  try {
    const body = {
      email: el("email").value.trim(),
      password: el("password").value
    };
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify(body)
    });
    cacheUser({ display_name: data.display_name, email: data.email, plan: data.plan });
    window.location.href = getRedirectUrl();
  } catch (err) {
    showFormError(
      err?.status === 429
        ? "Too many attempts — please wait a few minutes and try again."
        : err?.message || "Sign in failed."
    );
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign in";
    }
  }
});