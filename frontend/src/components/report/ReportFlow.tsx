"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CloudOff, Send, TriangleAlert } from "lucide-react";
import { useAttachments } from "@/components/compose/useAttachments";
import { Note } from "@/components/ui/Card";
import { useConfirm } from "@/components/ui/Confirm";
import { ApiError, api, errorMessage } from "@/lib/api";
import { locate, placeName } from "@/lib/map";
import type { Fix } from "@/lib/map";
import { rememberReport } from "@/lib/myReports";
import { DEFAULT_CENTER } from "@/lib/report";
import type { AccidentType, ReporterPage } from "@/lib/report";
import { BigButton, FlowBottomBar, FlowTopBar } from "./FlowChrome";
import { SentScreen } from "./SentScreen";
import { StartScreen } from "./StartScreen";
import { EMPTY_DRAFT, HurtStep, MediaStep, TypeStep, WhereStep, YouStep } from "./Steps";
import type { Draft } from "./Steps";

const STEPS = 5;
const DRAFT_KEY = "roadalert:report-draft";

/**
 * Reporting an accident on a phone: one question per screen, big targets,
 * the location found while the first questions are answered. Photos upload
 * as soon as they are taken. With no signal, the report waits and is sent
 * the moment the phone is back online.
 */
export function ReportFlow() {
  const confirm = useConfirm();
  const files = useAttachments();
  const [phase, setPhase] = useState<"start" | "flow" | "sent">("start");
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [types, setTypes] = useState<AccidentType[]>([]);
  const [typesError, setTypesError] = useState<string | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [sending, setSending] = useState<"no" | "uploads" | "sending" | "offline">("no");
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<ReporterPage | null>(null);
  const geocode = useRef<AbortController | null>(null);
  const geocodeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const set = useCallback((change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change })), []);

  const loadTypes = useCallback(() => {
    setTypesError(null);
    api<{ types: AccidentType[] }>("/public/types")
      .then((r) => setTypes(r.types))
      .catch((err) => setTypesError(errorMessage(err)));
  }, []);
  useEffect(() => {
    loadTypes();
  }, [loadTypes]);

  // a reload mid-way keeps what was answered (not the photos), for an hour
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
      if (saved && Date.now() - saved.at < 3600_000 && saved.draft) {
        setDraft({ ...EMPTY_DRAFT, ...saved.draft });
        setStep(Math.min(Math.max(Number(saved.step) || 0, 0), STEPS - 1));
        setPhase("flow");
      }
    } catch {
      /* nothing saved */
    }
  }, []);
  useEffect(() => {
    try {
      if (phase === "flow") sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, step, at: Date.now() }));
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage off */
    }
  }, [draft, step, phase]);

  /** Words for the point under the pin, a moment after the map stops. */
  const describe = useCallback(
    (latitude: number, longitude: number) => {
      if (geocodeTimer.current) clearTimeout(geocodeTimer.current);
      geocodeTimer.current = setTimeout(() => {
        geocode.current?.abort();
        const controller = new AbortController();
        geocode.current = controller;
        placeName(latitude, longitude, controller.signal).then((words) => !controller.signal.aborted && set({ placeGuess: words }));
      }, 700);
    },
    [set],
  );

  const findMe = useCallback(() => {
    setLocating(true);
    setLocateError(null);
    locate()
      .then((f) => {
        setFix(f);
        set({ latitude: f.latitude, longitude: f.longitude, accuracy: f.accuracy });
        describe(f.latitude, f.longitude);
      })
      .catch((err) => setLocateError(errorMessage(err)))
      .finally(() => setLocating(false));
  }, [set, describe]);

  const start = () => {
    setPhase("flow");
    setStep(0);
    // asked on the tap, so the phone's permission prompt follows a gesture; ready by the map step
    if (!fix) findMe();
  };

  const reset = useCallback(() => {
    setDraft(EMPTY_DRAFT);
    files.reset();
    setStep(0);
    setSendError(null);
    setSending("no");
    setPhase("start");
  }, [files]);

  const back = useCallback(() => (step === 0 ? setPhase("start") : setStep((s) => s - 1)), [step]);

  // the phone's own back button goes back a step instead of leaving
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    if (phase !== "flow") return;
    history.pushState({ reporting: true }, "");
    const onPop = () => {
      backRef.current();
      history.pushState({ reporting: true }, "");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [phase]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step, phase]);

  const close = async () => {
    const started = draft.typeId !== null || files.items.length > 0;
    if (!started) return reset();
    await confirm({
      title: "Stop this report?",
      message: "What you entered so far is not sent.",
      confirmLabel: "Stop",
      cancelLabel: "Keep reporting",
      tone: "danger",
      icon: TriangleAlert,
      action: async () => reset(),
    });
  };

  const send = useCallback(async () => {
    if (files.busy) return setSending("uploads");
    setSending("sending");
    setSendError(null);
    try {
      const place = [draft.landmark.trim(), draft.placeGuess].filter(Boolean).join(" · ") || null;
      const page = await api<ReporterPage>("/public/reports", {
        method: "POST",
        body: {
          typeId: draft.typeId,
          severity: draft.severity,
          injuredCount: draft.injuredCount,
          vehiclesCount: draft.vehiclesCount,
          peopleTrapped: draft.peopleTrapped,
          onFire: draft.onFire,
          blockingRoad: draft.blockingRoad,
          latitude: draft.latitude,
          longitude: draft.longitude,
          accuracy: draft.accuracy,
          place: place?.slice(0, 255),
          description: draft.description,
          name: draft.name,
          phone: draft.phone,
          website: draft.website,
          attachments: files.claims,
        },
      });
      rememberReport({ key: page.key, reference: page.report.reference, typeName: page.report.typeName, typeIcon: page.report.typeIcon, createdAt: page.report.createdAt });
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* storage off */
      }
      setSent(page);
      setPhase("sent");
      setSending("no");
    } catch (err) {
      // no connection: wait for it and send again by itself
      if (err instanceof ApiError && err.status === 0) return setSending("offline");
      setSendError(errorMessage(err));
      setSending("no");
    }
  }, [draft, files.busy, files.claims]);

  // waiting on photos still uploading: send when they are done
  useEffect(() => {
    if (sending === "uploads" && !files.busy) send();
  }, [sending, files.busy, send]);

  // waiting on a signal: try again when the phone says it is back, and every 8 seconds
  useEffect(() => {
    if (sending !== "offline") return;
    const again = () => send();
    window.addEventListener("online", again);
    const timer = setInterval(again, 8000);
    return () => {
      window.removeEventListener("online", again);
      clearInterval(timer);
    };
  }, [sending, send]);

  if (phase === "start") return <StartScreen onStart={start} />;
  if (phase === "sent" && sent) return <SentScreen page={sent} />;

  const type = types.find((t) => t.id === draft.typeId);
  const canNext = [draft.typeId !== null, draft.severity !== null, draft.latitude !== null, true, true][step];
  const photos = files.items.filter((i) => i.state === "done").length;
  const busy = sending !== "no";

  return (
    <div className="flex min-h-dvh flex-col">
      <FlowTopBar step={step} steps={STEPS} onBack={back} onClose={close} />

      <main key={step} className="mx-auto w-full max-w-xl flex-1 animate-rise px-4 pt-5 pb-6">
        {step === 0 &&
          (typesError ? (
            <Note icon={TriangleAlert} tone="danger">
              {typesError}{" "}
              <button type="button" className="font-semibold underline" onClick={loadTypes}>
                Try again
              </button>
            </Note>
          ) : (
            <TypeStep
              draft={draft}
              types={types}
              loading={types.length === 0}
              onPick={(t) => {
                set({ typeId: t.id, onFire: t.icon === "fire" ? true : draft.onFire });
                setStep(1);
              }}
            />
          ))}
        {step === 1 && <HurtStep draft={draft} set={set} />}
        {step === 2 && (
          <WhereStep
            draft={draft}
            set={set}
            fix={fix}
            locating={locating}
            locateError={locateError}
            onLocate={findMe}
            center={draft.latitude !== null ? { latitude: draft.latitude, longitude: draft.longitude! } : fix ?? DEFAULT_CENTER}
            onMove={(point, byHand) => {
              if (!byHand && !fix) return;
              set({ latitude: point.latitude, longitude: point.longitude, ...(byHand ? { accuracy: null } : {}) });
              describe(point.latitude, point.longitude);
            }}
          />
        )}
        {step === 3 && <MediaStep draft={draft} set={set} files={files} />}
        {step === 4 && <YouStep draft={draft} set={set} type={type} photos={photos} onEdit={setStep} />}
      </main>

      <FlowBottomBar>
        {sending === "offline" && (
          <Note icon={CloudOff} tone="warning">
            No signal. Your report is ready and will be sent as soon as the phone is back online. Keep this page open.
          </Note>
        )}
        {sendError && (
          <Note icon={TriangleAlert} tone="danger">
            {sendError}
          </Note>
        )}
        {step === 2 && draft.latitude === null && !locating && <p className="text-center text-xs text-muted">Allow location, or move the map to the place.</p>}
        {step < 3 ? (
          step > 0 && (
            <BigButton onClick={() => setStep(step + 1)} disabled={!canNext} icon={<ArrowRight className="size-5" aria-hidden />}>
              Next
            </BigButton>
          )
        ) : step === 3 ? (
          <>
            <BigButton onClick={() => setStep(4)} icon={<ArrowRight className="size-5" aria-hidden />}>
              {files.items.length || draft.description.trim() ? "Next" : "Skip"}
            </BigButton>
            <BigButton tone="plain" onClick={send} disabled={busy} icon={<Send className="size-5" aria-hidden />}>
              Send now
            </BigButton>
          </>
        ) : (
          <BigButton onClick={send} disabled={busy} icon={<Send className="size-5" aria-hidden />}>
            {sending === "uploads" ? "Finishing the uploads…" : sending === "sending" ? "Sending…" : sending === "offline" ? "Waiting for signal…" : "Send report"}
          </BigButton>
        )}
        {step === 0 && <p className="pb-1 text-center text-xs text-muted">Help is only alerted when you send, at the end.</p>}
      </FlowBottomBar>
    </div>
  );
}
