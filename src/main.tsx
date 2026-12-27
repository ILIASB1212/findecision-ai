import { t, language, setLanguage } from "./locale";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { AiConnect } from "@tensorpass/aiconnect";
import { AiConnectProvider, useAiConnect } from "@tensorpass/aiconnect-react";
import "@tensorpass/aiconnect-react/styles.css";
import {
  CircleHelp,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronDown,
  Plug,
  Unplug,
  X,
} from "lucide-react";
import { Tour } from "./Tour";
import { useScenario } from "./useScenario";
import { Calculator } from "./Calculator";
import { Chat, failureMessage, type ChatHandle } from "./Chat";
import {
  notice,
  defaults,
  inputs,
  post,
  sessionSchema,
  section,
  FY,
  type Draft,
  type Session,
} from "./api";
import "./style.css";

const siteKey = import.meta.env.VITE_TENSORPASS_SITE_KEY?.trim() || undefined;
const client = new AiConnect({
  siteKey,
  freeAnswers: false,
  signInCallback: "/callback.html",
});
function App() {
  const [lang, choose] = useState(language);
  const [tour, setTour] = useState(false);
  const [session, setSession] = useState<Session>();
  const [id, setId] = useState("atlas");
  const [loadError, setLoadError] = useState(false);
  const [draft, edit] = useState<Draft>(defaults);
  const validDraft = useRef(defaults);
  const [connectionError, setConnectionError] = useState("");

  const dialog = useRef<HTMLDialogElement>(null);
  const { state, openPicker } = useAiConnect();
  const connected = state.status === "connected";
  const connecting =
    state.status === "connecting" || state.status === "signingIn";
  async function start() {
    setLoadError(false);
    try {
      setSession(sessionSchema.parse(await post("session")));
    } catch {
      setLoadError(true);
    }
  }
  useEffect(() => {
    void start();
  }, []);
  function changeCompany(next: string) {
    edit(validDraft.current);
    setId(next);
  }
  function changeDraft(next: Draft) {
    edit(next);
    try {
      const terms = { ...next, overrides: undefined };
      inputs(terms, id);
      validDraft.current = terms;
    } catch {
      /* Keep the last valid assumptions for a case switch. */
    }
  }
  function connect() {
    dialog.current?.showModal();
  }
  async function disconnect() {
    try {
      await client.disconnect();
      setConnectionError("");
    } catch {
      setConnectionError(t("Disconnect failed. Check your account and retry."));
    }
  }
  const problem =
    connectionError ||
    (state.status === "error"
      ? failureMessage(state.code + " " + state.message)
      : state.status === "noWallet" && state.signInFailure
        ? t("Sign-in failed. Retry or choose another account.")
        : "");
  return (
    <>
      <a href="#calculator" className="skip">
        {t("Skip to calculator")}
      </a>
      <header className="mast">
        <svg
          className="waves"
          preserveAspectRatio="none"
          viewBox="0 0 1000 240"
          aria-hidden="true"
        >
          {Array.from({ length: 52 }, (_, i) => (
            <path
              key={i}
              d={
                "M0 " +
                (210 + i * 1.3) +
                " C320 " +
                (40 + i * 3) +
                " 445 " +
                (370 - i * 5.2) +
                " 690 " +
                (137 + i * 1.55) +
                " S940 " +
                (100 - i * 3.5) +
                " 1060 " +
                (25 + i * 2.2)
              }
              fill="none"
              stroke="#baff74"
              opacity={0.12 + i * 0.005}
              strokeWidth=".8"
            />
          ))}
        </svg>
        <nav className="wrap">
          <div className="brand">
            <svg viewBox="0 0 40 36" aria-hidden="true">
              <path
                d="M12 2h28L32 11H8zm-6 13h23l-8 9H3zM2 27h12l-7 8H0z"
                fill="currentColor"
              />
            </svg>
            FinDecision<span>AI</span>
          </div>
          <div className="nav-actions">
            <a
              className="method"
              href={section(id, "coverage")}
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen />
              {t("Methodology")}
            </a>
            <button
              className="lang"
              lang={lang === "fr" ? "en" : "fr"}
              aria-label={lang === "fr" ? "English" : "Français"}
              onClick={() => {
                const next = lang === "en" ? "fr" : "en";
                setLanguage(next);
                choose(next);
              }}
            >
              {lang === "fr" ? "EN" : "FR"}
            </button>
            <button
              className="connect"
              onClick={connected ? disconnect : connect}
              disabled={connecting}
            >
              {connected ? <Unplug /> : <Plug />}
              {connected
                ? t("Disconnect")
                : connecting
                  ? t("Connecting…")
                  : t("Connect AI")}
            </button>
          </div>
        </nav>
        <div className="hero wrap">
          <div>
            <h1>{t("Loan simulator")}</h1>
            <p>{t(notice)}</p>
          </div>
          <div className="selectors">
            <button
              className="tour-start"
              onClick={() => setTour(true)}
              disabled={!session}
            >
              <CircleHelp />
              {lang === "fr" ? "Visite" : "Take a tour"}
            </button>
            <label>
              <Building2 />
              <select
                aria-label={t("Company")}
                value={id}
                onChange={(e) => changeCompany(e.target.value)}
              >
                {session?.cases.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <span className="fiscal">
              <CalendarDays />
              {FY}
            </span>
          </div>
        </div>
      </header>
      <main className="wrap">
        {problem && (
          <p className="problem" role="alert">
            {problem}{" "}
            <button className="plain" onClick={connect}>
              {t("Choose account")}
            </button>
          </p>
        )}
        {session ? (
          <Workspace
            key={id + FY}
            id={id}
            company={session.cases.find((c) => c.id === id)!.name}
            draft={draft}
            edit={changeDraft}
            connect={connect}
            connected={connected}
            tour={tour}
            endTour={() => setTour(false)}
          />
        ) : loadError ? (
          <div role="alert" className="panel">
            {t("Cannot start the local session. Check the API on port 8000.")}{" "}
            <button className="plain" onClick={start}>
              {t("Retry")}
            </button>
          </div>
        ) : (
          <p role="status" className="panel">
            {t("Loading financial snapshot…")}
          </p>
        )}
        <footer>FinDecision AI · {t(notice)}</footer>
      </main>
      <dialog ref={dialog} aria-labelledby="consent">
        <div className="between">
          <h2 id="consent">{t("Connect through TensorPass")}</h2>
          <button
            className="plain"
            aria-label={t("Close")}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>{t(notice)}</p>
        <p>
          {t(
            "Choose your AI account. TensorPass sends this conversation and tool outputs from the browser to that provider. The local server receives tool arguments. Only use synthetic information.",
          )}
        </p>
        {state.status === "noWallet" && (
          <p>
            {t(
              "No AI Wallet detected. Use a supported browser sign-in or install and unlock the extension.",
            )}
          </p>
        )}
        {!siteKey && (
          <p className="alert">
            {t(
              "Site key missing. Set VITE_TENSORPASS_SITE_KEY in .env and restart Vite for TensorPass sign-in. An installed wallet can still connect.",
            )}
          </p>
        )}
        <button
          className="run"
          onClick={() => {
            dialog.current?.close();
            openPicker();
          }}
        >
          {t("Choose account")}
        </button>
      </dialog>
    </>
  );
}
function Workspace({
  id,
  company,
  draft,
  edit,
  connect,
  connected,
  tour,
  endTour,
}: {
  id: string;
  company: string;
  draft: Draft;
  edit: (draft: Draft) => void;
  connect: () => void;
  connected: boolean;
  tour: boolean;
  endTour: () => void;
}) {
  const model = useScenario(id, draft, edit);
  const conversation = useRef<ChatHandle>(null);
  function jump(target: string) {
    if (target === "calculator") conversation.current?.restore();
    requestAnimationFrame(() =>
      document.getElementById(target)?.scrollIntoView({ block: "start" }),
    );
  }
  return (
    <>
      {tour && <Tour model={model} close={endTour} />}
      <div className="phone-switch">
        <button className="plain" onClick={() => jump("calculator")}>
          {t("Calculator")}
        </button>
        <button className="plain" onClick={() => jump("chat")}>
          {t("TensorPass chat")}
        </button>
      </div>
      <div className="workspace">
        <Calculator
          company={company}
          model={model}
          ask={
            connected
              ? (question, pair) =>
                  conversation.current?.prepare(question, pair)
              : undefined
          }
        />
        <Chat
          ref={conversation}
          {...{ id, draft, connect, company, model }}
          apply={(d) => {
            model.edit(d, true);
            jump("calculator");
          }}
        />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <AiConnectProvider client={client}>
    <App />
  </AiConnectProvider>,
);
