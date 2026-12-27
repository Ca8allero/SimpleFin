import { useState, type FormEvent } from "react";
import { createAsset, ASSET_TYPE_LABELS, type AssetType } from "./activityApi";
import { inputClass, labelClass, primaryButtonClass, errorClass } from "./formStyles";

interface AssetFormProps {
  onCreated: () => void;
}

export default function AssetForm({ onCreated }: AssetFormProps) {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [assetType, setAssetType] = useState<AssetType>("stock");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim() === "") {
      setError("Enter the asset name.");
      return;
    }

    setSubmitting(true);
    try {
      await createAsset({ name: name.trim(), symbol: symbol.trim(), assetType });
      setName("");
      setSymbol("");
      onCreated();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className={labelClass}>Name</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder="e.g. Apple Inc."
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Symbol (optional)</label>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className={inputClass}
            placeholder="e.g. AAPL"
          />
        </div>
        <div>
          <label className={labelClass}>Type</label>
          <select
            value={assetType}
            onChange={(e) => setAssetType(e.target.value as AssetType)}
            className={inputClass}
          >
            {(Object.keys(ASSET_TYPE_LABELS) as AssetType[]).map((t) => (
              <option key={t} value={t}>
                {ASSET_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <p className={errorClass}>{error}</p>}

      <button type="submit" disabled={submitting} className={primaryButtonClass}>
        {submitting ? "Saving..." : "Add asset"}
      </button>
    </form>
  );
}