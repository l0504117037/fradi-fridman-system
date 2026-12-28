// שדה "קוד לשעון" בטופס עובדת, עם הגרלת קוד
export default function ClockCodeField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <>
      <label>
        קוד לשעון הנוכחות (4 ספרות)
        <input
          inputMode="numeric"
          pattern="\d{4}"
          maxLength={4}
          title="4 ספרות"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        />
      </label>
      <button type="button" onClick={() => onChange(String(Math.floor(1000 + Math.random() * 9000)))}>
        הגרלת קוד
      </button>
    </>
  );
}
