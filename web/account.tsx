import { useState, type FormEvent } from "react";
import { api } from "./api";
export function Account({ user, change }: { user: string | null; change: (name: string | null) => void }) {
  const [open, setOpen] = useState(false),
    [signup, setSignup] = useState(false),
    [note, setNote] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNote("Signing in…");
    try {
      const data = await api(
        signup ? "/auth/signup" : "/auth/login",
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      localStorage.setItem("token", data.token);
      localStorage.setItem("name", data.user.name);
      localStorage.setItem("uid", data.user.id);
      change(data.user.name);
      setOpen(false);
      setNote("");
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  if (user)
    return (
      <button
        onClick={() => {
          for (const key of ["token", "name", "uid"]) localStorage.removeItem(key);
          change(null);
        }}
      >
        Log out
      </button>
    );
  return (
    <>
      <button onClick={() => setOpen(!open)}>{open ? "Close" : "Log in"}</button>
      {open && (
        <form className="login panel" onSubmit={submit}>
          <h2>{signup ? "Join the match" : "Welcome back"}</h2>
          {signup && <input placeholder="Name" aria-label="Name" name="name" required />}
          <input placeholder="Email" aria-label="Email" name="email" type="email" required />
          <input
            placeholder="Password"
            aria-label="Password"
            name="password"
            type="password"
            minLength={6}
            required
          />
          <button>{signup ? "Sign up" : "Log in"}</button>
          <button className="light" type="button" onClick={() => setSignup(!signup)}>
            {signup ? "Existing account" : "Create an account"}
          </button>
          <span role="alert">{note}</span>
        </form>
      )}
    </>
  );
}
