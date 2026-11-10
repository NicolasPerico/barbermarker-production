"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";

const LoginGradient = dynamic(() => import("./LoginGradient"), { ssr: false });

class GradientBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function LoginBackground() {
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return (
    <div className="login-gradient pointer-events-none absolute inset-y-0 left-0 -z-10 hidden lg:block" aria-hidden="true">
      <GradientBoundary>
        {!reducedMotion ? <LoginGradient /> : null}
      </GradientBoundary>
      <div className="login-gradient-shade absolute inset-0" />
    </div>
  );
}
