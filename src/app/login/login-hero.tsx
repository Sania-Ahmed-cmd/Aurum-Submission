"use client";

import Image from "next/image";
import { useState } from "react";

export function LoginHero() {
  const [imageFailed, setImageFailed] = useState(false);
  return <aside className={`auth-aside${imageFailed ? " image-fallback" : ""}`}>
    {!imageFailed && <Image className="auth-hero-image" src="/images/login-residence.png" alt="Landscaped luxury residential tower in warm natural light" fill priority sizes="(max-width: 760px) 100vw, 65vw" onError={() => setImageFailed(true)} />}
    <span className="eyebrow">AURUM PROPERTY GROUP</span>
    <p>Residential portfolio management, with clarity at every step.</p>
  </aside>;
}
