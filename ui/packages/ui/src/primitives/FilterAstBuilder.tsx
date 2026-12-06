import { useId, useState } from "react";
import { BrandIcon } from "./BrandIcon";
import { Button } from "./Button";
import { Input } from "./Input";
import { Popover } from "./Popover";
import { Select } from "./Select";

export type FilterAstOp = "eq" | "neq" | "in" | "contains" | "prefix" | "regex";

export interface FilterAstLeaf {
  dimension: string;
  op: FilterAstOp;
  value: string | string[];
}

export type FilterAstExpr =
  | { and: FilterAstExpr[] }
  | { or: FilterAstExpr[] }
  | { not: FilterAstExpr }
  | FilterAstLeaf;

export interface FilterAstBuilderProps {
  activeExpr?: FilterAstExpr;
  onAddLeaf: (leaf: FilterAstLeaf) => void;
  onApplyExpr: (expr: FilterAstExpr | undefined) => void;
  onApplyRawFlat?: (raw: string) => void;
}

const DIMENSION_OPTIONS = [
  { value: "path", label: "Page Path" },
  { value: "entry_page", label: "Entry Page" },
  { value: "exit_page", label: "Exit Page" },
  { value: "country", label: "Country" },
  { value: "region", label: "Region" },
  { value: "channel", label: "Channel" },
  { value: "source", label: "Source" },
  { value: "referrer", label: "Referrer URL" },
  { value: "utm_source", label: "UTM Source" },
  { value: "utm_medium", label: "UTM Medium" },
  { value: "utm_campaign", label: "UTM Campaign" },
  { value: "device", label: "Device" },
  { value: "browser", label: "Browser" },
  { value: "os", label: "OS" },
  { value: "viewport", label: "Viewport" },
  { value: "event_name", label: "Event Name" },
];

const OP_OPTIONS: Array<{ value: FilterAstOp; label: string }> = [
  { value: "eq", label: "equals (eq)" },
  { value: "neq", label: "not equals (neq)" },
  { value: "contains", label: "contains" },
  { value: "prefix", label: "starts with (prefix)" },
  { value: "regex", label: "matches regex" },
  { value: "in", label: "in list (a|b)" },
];

const QUICK_SUGGESTIONS: Record<string, string[]> = {
  country: ["US", "GB", "DE", "CA", "FR", "JP"],
  channel: ["Direct", "Organic Search", "Referral", "Social", "Email"],
  device: ["desktop", "mobile", "tablet"],
  path: ["/", "/pricing", "/docs", "/checkout"],
  event_name: ["pageview", "signup", "purchase"],
};

interface ClauseDraft {
  dimension: string;
  op: FilterAstOp;
  value: string;
}

function toLeaf(draft: ClauseDraft): FilterAstLeaf {
  const val = draft.value.trim();
  if (draft.op === "in") {
    return {
      dimension: draft.dimension,
      op: "in",
      value: val
        .split("|")
        .map((v) => v.trim())
        .filter(Boolean),
    };
  }
  return { dimension: draft.dimension, op: draft.op, value: val };
}

export function FilterAstBuilder({
  activeExpr,
  onAddLeaf,
  onApplyExpr,
  onApplyRawFlat,
}: FilterAstBuilderProps) {
  const [mode, setMode] = useState<"rule" | "group" | "raw">("rule");
  const [rule, setRule] = useState<ClauseDraft>({ dimension: "country", op: "eq", value: "" });
  const [combinator, setCombinator] = useState<"and" | "or">("and");
  const [negate, setNegate] = useState(false);
  const [clauses, setClauses] = useState<ClauseDraft[]>([
    { dimension: "country", op: "eq", value: "US" },
    { dimension: "device", op: "eq", value: "desktop" },
  ]);
  const [rawText, setRawText] = useState(() =>
    activeExpr ? JSON.stringify(activeExpr, null, 2) : "",
  );
  const [rawError, setRawError] = useState<string | null>(null);
  const datalistId = useId();
  const suggestions = QUICK_SUGGESTIONS[rule.dimension] ?? [];

  const handleApplyGroup = () => {
    const valid = clauses.filter((c) => c.value.trim().length > 0).map(toLeaf);
    if (valid.length === 0) return;
    const base: FilterAstExpr =
      valid.length === 1 ? valid[0]! : combinator === "and" ? { and: valid } : { or: valid };
    onApplyExpr(negate ? { not: base } : base);
  };

  const handleApplyRaw = () => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setRawError(null);
      onApplyExpr(undefined);
      return;
    }
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as FilterAstExpr;
        if (!parsed || typeof parsed !== "object") {
          setRawError("JSON must be a FilterExpr object.");
          return;
        }
        setRawError(null);
        onApplyExpr(parsed);
      } catch {
        setRawError("Invalid JSON FilterExpr.");
      }
      return;
    }
    if (onApplyRawFlat) {
      setRawError(null);
      onApplyRawFlat(trimmed);
      return;
    }
    setRawError("Enter a JSON FilterExpr object or dim:val expression.");
  };

  return (
    <Popover
      trigger={
        <Button variant="secondary" aria-label="Open visual filter builder">
          <BrandIcon name="rm-filter" />
          <span>+ Add Filter</span>
        </Button>
      }
    >
      <div className="w-80 sm:w-96 flex flex-col gap-3">
        <div className="flex items-center gap-1 border-b border-(--border-hairline) pb-2">
          <Button variant={mode === "rule" ? "primary" : "ghost"} onClick={() => setMode("rule")}>
            Rule
          </Button>
          <Button variant={mode === "group" ? "primary" : "ghost"} onClick={() => setMode("group")}>
            AND / OR / NOT
          </Button>
          <Button
            variant={mode === "raw" ? "primary" : "ghost"}
            onClick={() => {
              setRawText(activeExpr ? JSON.stringify(activeExpr, null, 2) : rawText);
              setMode("raw");
            }}
          >
            Raw AST
          </Button>
        </div>

        {mode === "rule" ? (
          <div className="flex flex-col gap-2">
            <Select
              ariaLabel="Filter dimension"
              value={rule.dimension}
              onValueChange={(dimension) => setRule((r) => ({ ...r, dimension }))}
              options={DIMENSION_OPTIONS}
            />
            <Select<FilterAstOp>
              ariaLabel="Filter operator"
              value={rule.op}
              onValueChange={(op) => setRule((r) => ({ ...r, op }))}
              options={OP_OPTIONS}
            />
            <Input
              aria-label="Filter value"
              list={datalistId}
              placeholder={rule.op === "regex" ? "^/blog/.*" : "Value"}
              value={rule.value}
              onChange={(e) => setRule((r) => ({ ...r, value: e.target.value }))}
            />
            <datalist id={datalistId}>
              {suggestions.map((val) => (
                <option key={val} value={val} />
              ))}
            </datalist>
            {suggestions.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {suggestions.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRule((r) => ({ ...r, value: val }))}
                    className="rm-tabular border border-(--border-hairline) bg-(--bg-elevated) px-1.5 py-0.5 text-(length:--text-xs) text-(--fg-secondary) hover:text-(--fg-primary) rounded-xs cursor-pointer"
                  >
                    {val}
                  </button>
                ))}
              </div>
            ) : null}
            <Button
              variant="primary"
              disabled={!rule.value.trim()}
              onClick={() => {
                onAddLeaf(toLeaf(rule));
                setRule((r) => ({ ...r, value: "" }));
              }}
            >
              Add Filter Pill
            </Button>
          </div>
        ) : null}

        {mode === "group" ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Group combinator">
                <Button
                  variant={combinator === "and" ? "primary" : "secondary"}
                  onClick={() => setCombinator("and")}
                >
                  AND
                </Button>
                <Button
                  variant={combinator === "or" ? "primary" : "secondary"}
                  onClick={() => setCombinator("or")}
                >
                  OR
                </Button>
              </div>
              <Button
                variant={negate ? "primary" : "secondary"}
                aria-pressed={negate}
                onClick={() => setNegate((n) => !n)}
              >
                {negate ? "NOT (Active)" : "Wrap NOT"}
              </Button>
            </div>

            <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
              {clauses.map((clause, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_92px_1fr_auto] gap-1 items-center">
                  <Select
                    ariaLabel={`Clause ${idx + 1} dimension`}
                    value={clause.dimension}
                    onValueChange={(dimension) =>
                      setClauses((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, dimension } : c)),
                      )
                    }
                    options={DIMENSION_OPTIONS}
                  />
                  <Select<FilterAstOp>
                    ariaLabel={`Clause ${idx + 1} operator`}
                    value={clause.op}
                    onValueChange={(op) =>
                      setClauses((prev) => prev.map((c, i) => (i === idx ? { ...c, op } : c)))
                    }
                    options={OP_OPTIONS}
                  />
                  <Input
                    aria-label={`Clause ${idx + 1} value`}
                    value={clause.value}
                    placeholder="value"
                    onChange={(e) =>
                      setClauses((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c)),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    aria-label={`Remove clause ${idx + 1}`}
                    disabled={clauses.length <= 1}
                    onClick={() => setClauses((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                variant="secondary"
                onClick={() =>
                  setClauses((prev) => [...prev, { dimension: "path", op: "prefix", value: "/" }])
                }
              >
                + Clause
              </Button>
              <Button
                variant="primary"
                disabled={clauses.every((c) => !c.value.trim())}
                onClick={handleApplyGroup}
              >
                Apply AST Group
              </Button>
            </div>
          </div>
        ) : null}

        {mode === "raw" ? (
          <div className="flex flex-col gap-2">
            <textarea
              aria-label="Raw boolean filter AST JSON"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder='{"or":[{"dimension":"country","op":"eq","value":"US"},{"dimension":"path","op":"regex","value":"^/docs"}]}'
              className="w-full rm-tabular border border-(--border-strong) bg-(--bg-sunken) p-2 text-(length:--text-xs) text-(--fg-primary) rounded-xs"
            />
            {rawError ? (
              <p role="alert" className="text-(length:--text-xs) text-(--signal-crit)">
                {rawError}
              </p>
            ) : null}
            <Button variant="primary" onClick={handleApplyRaw}>
              Apply Expression
            </Button>
          </div>
        ) : null}
      </div>
    </Popover>
  );
}
