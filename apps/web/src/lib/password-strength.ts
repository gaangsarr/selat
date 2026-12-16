import type { Language } from "@/lib/i18n/config";

export interface PasswordStrength {
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
  hint: string;
}

export function evaluatePasswordStrength(
  pwd: string,
  language: Language = "id"
): PasswordStrength {
  const en = language === "en";
  if (!pwd) {
    return {
      level: 0,
      label: "",
      barColor: "#E2ECF5",
      textColor: "text-selat-muted",
      hint: en
        ? "At least 6 characters. Mix in uppercase letters, numbers, and symbols."
        : "Minimal 6 karakter. Kombinasikan huruf besar, angka, dan simbol.",
    };
  }

  const hasLower = /[a-z]/.test(pwd);
  const hasUpper = /[A-Z]/.test(pwd);
  const hasNumber = /\d/.test(pwd);
  const hasSymbol = /[^A-Za-z0-9]/.test(pwd);
  const varieties = [hasLower, hasUpper, hasNumber, hasSymbol].filter(
    Boolean
  ).length;

  let level: 1 | 2 | 3 | 4 = 1;
  if (pwd.length < 6) {
    level = 1;
  } else if (
    (pwd.length >= 8 && varieties >= 4) ||
    (pwd.length >= 12 && varieties >= 3)
  ) {
    level = 4;
  } else if (pwd.length >= 8 && varieties >= 3) {
    level = 3;
  } else if (pwd.length >= 6 && varieties >= 2) {
    level = 2;
  } else {
    level = 1;
  }

  const missing: string[] = [];
  if (pwd.length < 8) missing.push(en ? "8+ characters" : "8+ karakter");
  if (!hasUpper) missing.push(en ? "an uppercase letter" : "huruf besar");
  if (!hasNumber) missing.push(en ? "a number" : "angka");
  if (!hasSymbol) missing.push(en ? "a symbol" : "simbol");

  const hint =
    level === 4
      ? en
        ? "That's a very strong password."
        : "Kombinasi kata sandi sangat kuat."
      : en
        ? `Tip: add ${missing.slice(0, 2).join(" & ")}.`
        : `Saran: tambah ${missing.slice(0, 2).join(" & ")}.`;

  if (level === 1) {
    return {
      level: 1,
      label: en ? "Very weak" : "Sangat Rendah",
      barColor: "#D9383E",
      textColor: "text-[#B4232E]",
      hint,
    };
  }
  if (level === 2) {
    return {
      level: 2,
      label: en ? "Weak" : "Rendah",
      barColor: "#E59400",
      textColor: "text-[#7A4E00]",
      hint,
    };
  }
  if (level === 3) {
    return {
      level: 3,
      label: en ? "Strong" : "Tinggi",
      barColor: "#0C7BB8",
      textColor: "text-[#0A699E]",
      hint,
    };
  }
  return {
    level: 4,
    label: en ? "Very strong" : "Sangat Tinggi",
    barColor: "#239B68",
    textColor: "text-[#146343]",
    hint,
  };
}
