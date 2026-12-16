/**
 * Vysvetlenie nad vypnutými tlačidlami Zdieľať / Poslať, keď firma doklady
 * nemôže odosielať (`useVystupAppky`). Text nesmie spomínať predplatné.
 */
export function PoznamkaVystupu({ text }: { text: string }) {
  return (
    <p
      role="note"
      data-vystup="zakazany"
      className="rounded-app-sm bg-app-pozor-jemna p-3 text-[13px] leading-snug text-app-text"
    >
      {text}
    </p>
  );
}
