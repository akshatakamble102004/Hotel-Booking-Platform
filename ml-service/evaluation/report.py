"""Prints the locally evaluated metrics next to the research-paper reference values.

    python -m evaluation.report
"""
from inference.registry import metrics


def main():
    m = metrics()
    if not m:
        print("No metrics yet. Run: python -m training.train_all")
        return
    if "cancellation" in m:
        c = m["cancellation"]
        print(f"\nCancellation ({c['data_source']}) selected={c['selected_model']}")
        for k, v in c["models"].items():
            print(f"  {k:22s} ROC-AUC {v['roc_auc']:.3f}  F1 {v['f1']:.3f}  P {v['precision']:.3f}  R {v['recall']:.3f}")
        print(f"  paper reference: {c['paper_reference']}")
    if "adr" in m:
        a = m["adr"]
        print(f"\nADR ({a['currency']}) selected={a['selected_model']}")
        for k, v in a["models"].items():
            print(f"  {k:22s} MAE {v['mae']:.2f}  RMSE {v['rmse']:.2f}  R2 {v['r2']:.3f}")
        print(f"  paper reference: {a['paper_reference']}")
    if "demand" in m:
        d = m["demand"]
        print("\nWeekly demand (MAPE %)")
        for hotel, models in d["models"].items():
            print(f"  {hotel}: " + ", ".join(f"{k} {v['mape_pct']:.1f}" for k, v in models.items()))
        print(f"  paper reference: {d['paper_reference']}")
    if "reviews" in m:
        r = m["reviews"]
        print(f"\nReview sentiment ({r['data_source']}) selected={r['selected_model']}")
        for k, v in r["models"].items():
            print(f"  {k:22s} macro-F1 {v['macro_f1']:.3f}  acc {v['accuracy']:.3f}")
        print(f"  inconsistency AUC {r['inconsistency_detection']['roc_auc']:.3f}")
        if r.get("data_source_note"):
            print(f"  NOTE: {r['data_source_note']}")
        print(f"  paper reference: {r['paper_reference']}")
    if "pricing" in m:
        p = m["pricing"]["evaluation"]
        print(f"\nQ-learning pricing: revenue uplift vs fixed {p['revenue_uplift_vs_fixed_pct']}% (by demand {p['uplift_by_demand_pct']})")
    if "growth" in m:
        g = m["growth"]
        print(f"\nGrowth ({g['data_source']}): {g['models']}")


if __name__ == "__main__":
    main()
