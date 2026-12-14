export interface PasswordStrength {
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
  hint: string;
}

export function evaluatePasswordStrength(pwd: string): PasswordStrength {
  if (!pwd) {
    return {
      level: 0,
      label: "",
      barColor: "#E2ECF5",
      textColor: "text-selat-muted",
      hint: "Minimal 6 karakter. Kombinasikan huruf besar, angka, dan simbol.",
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
  if (pwd.length < 8) missing.push("8+ karakter");
  if (!hasUpper) missing.push("huruf besar");
  if (!hasNumber) missing.push("angka");
  if (!hasSymbol) missing.push("simbol");

  const hint =
    level === 4
      ? "Kombinasi kata sandi sangat kuat."
      : `Saran: tambah ${missing.slice(0, 2).join(" & ")}.`;

  if (level === 1) {
    return {
      level: 1,
      label: "Sangat Rendah",
      barColor: "#D9383E",
      textColor: "text-[#B4232E]",
      hint,
    };
  }
  if (level === 2) {
    return {
      level: 2,
      label: "Rendah",
      barColor: "#E59400",
      textColor: "text-[#7A4E00]",
      hint,
    };
  }
  if (level === 3) {
    return {
      level: 3,
      label: "Tinggi",
      barColor: "#0C7BB8",
      textColor: "text-[#0A699E]",
      hint,
    };
  }
  return {
    level: 4,
    label: "Sangat Tinggi",
    barColor: "#239B68",
    textColor: "text-[#146343]",
    hint,
  };
}
