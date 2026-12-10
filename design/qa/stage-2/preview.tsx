import { offlineCompany } from "./offline-company";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Shell } from "../../../src/components/Shell";
import { Login } from "../../../src/components/Login";
import type {
  Workspace,
  Preferences,
  Hit,
  Theme,
} from "../../../src/lib/workspace";
declare global {
  interface Window {
    stageTwo: {
      dbFiles: Record<string, string>;
      people: Record<string, Workspace>;
      records: (Hit & { terms: string })[];
    };
  }
}
document.documentElement.classList.toggle("optB", localStorage.getItem("optB") !== "0");
function Preview() {
  const data = window.stageTwo;
  const [role, setRole] = useState("bde"),
    [loginTheme, setLoginTheme] = useState<Theme>("paper");
  function choose(next: string) {
    history.replaceState(null, "", location.href.split("#")[0]);
    setRole(next);
  }
  const workspace = data.people[role];
  function stored(): Preferences {
    try {
      return JSON.parse(localStorage.getItem("stage2-" + role) ?? "{}");
    } catch {
      return {};
    }
  }
  const settings = stored();
  const profile = workspace
    ? {
        ...workspace.profile,
        theme: settings.theme ?? workspace.profile.theme,
        density: settings.density ?? workspace.profile.density,
        calling_name: settings.calling ?? workspace.profile.calling_name,
      }
    : null;
  return (
    <>
      <div
        className="previewBar"
        role="region"
        aria-label="Local preview controls"
      >
        <span>Local preview</span>
        <label>
          View{" "}
          <select
            aria-label="Preview view"
            value={role}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="bde">BDE</option>
            <option value="manager">Manager</option>
            <option value="signin">Sign in</option>
          </select>
        </label>
        <label>
          Colours{" "}
          <select
            aria-label="Colour option"
            defaultValue={localStorage.getItem("optB") === "0" ? "a" : "b"}
            onChange={(e) => {
              const b = e.target.value === "b";
              localStorage.setItem("optB", b ? "1" : "0");
              document.documentElement.classList.toggle("optB", b);
            }}
          >
            <option value="a">Option A: cream</option>
            <option value="b">Option B: cream and colour</option>
          </select>
        </label>
        {role === "signin" && (
          <small>Choose BDE or Manager to explore with sample records.</small>
        )}
      </div>
      {role === "signin" || !profile ? (
        <Login
          authenticate={async () => ({
            ok: false,
            message:
              "This offline preview uses the BDE and Manager choices above.",
          })}
        />
      ) : (
        <Shell
          key={role}
          companyAction={(action, p) => offlineCompany(profile.id, action, p)}
          data={{ ...workspace, profile }}
          save={async (v) =>
            localStorage.setItem(
              "stage2-" + role,
              JSON.stringify({ ...stored(), ...v }),
            )
          }
          search={async (term) =>
            (await offlineCompany(profile.id, "search", { term })) as Hit[]
          }
          logout={async () => {
            setLoginTheme(profile.theme);
            choose("signin");
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
