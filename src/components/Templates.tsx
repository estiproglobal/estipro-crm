"use client";
import { useEffect, useState } from "react";
import { mergeFields, mergeText, type Template } from "../lib/logging";
import { message, words, type CompanyCall } from "../lib/companies";
export function Templates({
  call,
  calling,
}: {
  call: CompanyCall;
  calling: string;
}) {
  const [list, setList] = useState<Template[] | null>(null),
    [id, setId] = useState(""),
    [filter, setFilter] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({
      calling_name: calling,
    }),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [rev, setRev] = useState(0);
  useEffect(() => {
    let live = true;
    call("templates", {})
      .then((v) => {
        if (!Array.isArray(v)) throw Error("Templates could not load.");
        if (live) {
          setList(v);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [call, rev]);
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={() => setRev((v) => v + 1)}>Try again</button>
      </p>
    );
  if (!list) return <p role="status">Loading templates...</p>;
  const rows = list.filter((t) =>
      (t.name + " " + t.channel).toLowerCase().includes(filter.toLowerCase()),
    ),
    chosen = rows.find((t) => t.id === id) ?? rows[0];
  const body = chosen ? mergeText(chosen.body, fields) : "",
    subject = mergeText(chosen?.subject ?? "", fields),
    ready = chosen && mergeFields(chosen).every((k) => fields[k]?.trim());
  return (
    <div className="templateLibrary">
      <div className="coHeading">
        <div>
          <h2>Message templates</h2>
          <p>{list.length} templates</p>
        </div>
        <input
          aria-label="Find a template"
          placeholder="Find a template"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setNotice("");
          }}
        />
      </div>
      {chosen ? (
        <div className="templateLayout">
          <div className="templateNames">
            {rows.map((t) => (
              <button
                key={t.id}
                aria-pressed={t.id === chosen.id}
                onClick={() => {
                  setId(t.id);
                  setNotice("");
                }}
              >
                <b>{t.name}</b>
                <small>{words(t.channel)}</small>
              </button>
            ))}
          </div>
          <section>
            <h2>{chosen.name}</h2>
            <div className="formGrid coForm">
              {mergeFields(chosen).map((k) => (
                <label key={k}>
                  {words(k)}
                  <input
                    value={fields[k] ?? ""}
                    onChange={(e) =>
                      setFields({ ...fields, [k]: e.target.value })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="draft">
              <b>{subject}</b>
              <p>{body}</p>
            </div>
            <div className="workButtons">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(body);
                    setNotice("Copied template.");
                  } catch {
                    setNotice("Select and copy the draft text.");
                  }
                }}
              >
                Copy text
              </button>
              {chosen.channel === "email" && ready && (
                <a
                  className="linkButton"
                  href={
                    "mailto:?subject=" +
                    encodeURIComponent(subject) +
                    "&body=" +
                    encodeURIComponent(body)
                  }
                >
                  Open email draft
                </a>
              )}
            </div>
            <p role="status">{notice}</p>
          </section>
        </div>
      ) : (
        <p>No matching templates.</p>
      )}
    </div>
  );
}
