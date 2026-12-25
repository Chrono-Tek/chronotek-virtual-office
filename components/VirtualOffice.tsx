"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OfficeApp } from "@/components/office/OfficeApp";

type DeviceStart = {
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string | null;
  expires_in: number;
  interval: number;
  device_token: string;
};

type DevicePhase = "idle" | "starting" | "waiting" | "denied" | "expired" | "error";

type Props = {
  initialAuthenticated: boolean;
  oauthError: string | null;
  oauthErrorDescription: string | null;
  authOk: boolean;
};

export function VirtualOffice({
  initialAuthenticated,
  oauthError,
  oauthErrorDescription,
  authOk,
}: Props) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [signInOpen, setSignInOpen] = useState(false);
  const [devicePhase, setDevicePhase] = useState<DevicePhase>("idle");
  const [device, setDevice] = useState<DeviceStart | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [embedded, setEmbedded] = useState(false);
  const deviceStarted = useRef(false);

  useEffect(() => {
    setEmbedded(window.self !== window.top);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { authenticated?: boolean }) => {
        if (body.authenticated) setAuthenticated(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!authenticated || !authOk) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("auth")) return;
    url.searchParams.delete("auth");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}` || "/");
  }, [authenticated, authOk]);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
  };

  const startDeviceSignIn = useCallback(async () => {
    setSignInOpen(true);
    setDevicePhase("starting");
    setDeviceError(null);
    try {
      const response = await fetch("/api/auth/device/start", { method: "POST" });
      const body = (await response.json()) as DeviceStart & { message?: string };
      if (!response.ok || !body.device_token || !body.user_code) {
        setDevicePhase("error");
        setDeviceError(body.message || "Device sign-in could not start.");
        return;
      }
      setDevice(body);
      setDevicePhase("waiting");
    } catch {
      setDevicePhase("error");
      setDeviceError("Device sign-in could not reach Chronotek.");
    }
  }, []);

  useEffect(() => {
    if (!embedded || authenticated || deviceStarted.current) return;
    deviceStarted.current = true;
    void startDeviceSignIn();
  }, [authenticated, embedded, startDeviceSignIn]);

  useEffect(() => {
    if (devicePhase !== "waiting" || !device) return;
    let cancelled = false;
    let intervalMs = Math.max(device.interval, 5) * 1000;
    let timer = 0;

    const schedule = () => {
      timer = window.setTimeout(() => void poll(), intervalMs);
    };

    const poll = async () => {
      try {
        const response = await fetch("/api/auth/device/poll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device_token: device.device_token }),
        });
        const body = (await response.json()) as { status?: string; message?: string };
        if (cancelled) return;
        if (body.status === "authenticated") {
          setAuthenticated(true);
          setDevicePhase("idle");
          setSignInOpen(false);
          return;
        }
        if (body.status === "slow_down") {
          intervalMs += 5000;
          schedule();
          return;
        }
        if (body.status === "denied") {
          setDevicePhase("denied");
          return;
        }
        if (body.status === "expired") {
          setDevicePhase("expired");
          return;
        }
        if (!response.ok || body.status === "error") {
          setDevicePhase("error");
          setDeviceError(body.message || "Device sign-in could not be completed.");
          return;
        }
        schedule();
      } catch {
        if (!cancelled) {
          setDevicePhase("error");
          setDeviceError("Device sign-in lost contact while waiting for approval.");
        }
      }
    };

    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [device, devicePhase]);

  const errorText = oauthError
    ? oauthErrorDescription
      ? `${oauthError}: ${oauthErrorDescription}`
      : oauthError
    : null;

  return (
    <>
      <OfficeApp
        authenticated={authenticated}
        onSignIn={() => setSignInOpen(true)}
        onDeviceSignIn={() => void startDeviceSignIn()}
        onSignOut={() => void signOut()}
      />
      {signInOpen && !authenticated ? (
        <div className="signin-overlay" role="dialog" aria-modal="true" aria-labelledby="signin-title">
          <div className="signin-card">
            <button type="button" className="signin-close" onClick={() => setSignInOpen(false)}>
              Close
            </button>
            <p className="kicker">Read-only · agent.read</p>
            <h2 id="signin-title">Sign in to Chronotek Pro</h2>
            <p>
              Device Code is the primary sign-in so this office works on any apps.grok.bot URL and
              inside Grok&apos;s embedded browser. Tokens stay in a sealed HttpOnly cookie.
            </p>
            {errorText ? <div className="error-box">{errorText}</div> : null}
            {devicePhase === "waiting" && device ? (
              <div className="device-panel">
                <div className="kicker">Device code</div>
                <div className="device-code">{device.user_code}</div>
                <a
                  className="cta"
                  href={device.verification_uri_complete || device.verification_uri}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Approve in Chronotek
                </a>
                <p className="device-wait">Waiting for approval…</p>
              </div>
            ) : null}
            {devicePhase === "starting" ? <p className="device-wait">Starting device sign-in…</p> : null}
            {devicePhase === "denied" || devicePhase === "expired" || devicePhase === "error" ? (
              <div className="error-box">
                {devicePhase === "denied"
                  ? "Chronotek denied this device sign-in"
                  : devicePhase === "expired"
                    ? "Device code expired"
                    : deviceError || "Device sign-in failed"}
              </div>
            ) : null}
            {devicePhase !== "waiting" && devicePhase !== "starting" ? (
              <button className="cta" type="button" onClick={() => void startDeviceSignIn()}>
                Sign in with Device Code
              </button>
            ) : null}
            {!embedded ? (
              <a className="cta secondary" href="/api/auth/login">
                Sign in with browser redirect
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
