import React from "react";
import { CampusLogoMarquee } from "@/components/landing/campus-logo-marquee";
import { FeatureShowcase } from "@/components/landing/feature-showcase";
import { GuestVsAccountSection } from "@/components/landing/guest-vs-account-section";
import { HeroCampusFinder } from "@/components/landing/hero-campus-finder";
import { HowItWorksSection } from "@/components/landing/how-it-works-section";
import { LandingFooter } from "@/components/landing/landing-footer";
import { PrivacyTrustSection } from "@/components/landing/privacy-trust-section";
import { StudentContrastSection } from "@/components/landing/student-contrast-section";

export default function LandingPage() {
  return (
    <div className="flex flex-col">
      <HeroCampusFinder />
      <StudentContrastSection />
      <CampusLogoMarquee />
      <FeatureShowcase />
      <PrivacyTrustSection />
      <HowItWorksSection />
      <GuestVsAccountSection />
      <LandingFooter />
    </div>
  );
}
