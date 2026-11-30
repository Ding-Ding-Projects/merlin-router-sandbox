import { api } from "./api.js";
import { applyTheme } from "./prefs.js";

applyTheme();

const form = document.getElementById("login-form");
const error = document.getElementById("login-error");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  error.hidden = true;
  const data = new FormData(form);
  try {
    await api.signIn({
      username: String(data.get("username")).trim(),
      password: String(data.get("password")),
    });
    location.href = "/";
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  }
});

api
  .authState()
  .then((state) => {
    if (!state.hasOwner) location.href = "/setup";
    else if (state.signedIn) location.href = "/";
  })
  .catch(() => {});
