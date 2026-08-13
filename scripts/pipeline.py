import os
import json
import numpy as np
import pandas as pd

# ─────────────────────────────────────────────────────────────────────────────
#  ROADMAP CAPACITY CONSTANTS
#  Treat the top-1000 backlog as the "active pipeline".
#  Q1 (Now): 15 features — genuinely shippable this quarter.
#  Q2 (Next): 35 features — committed next quarter.
#  Q3 (Later-close): 80 features — planned but not committed.
#  Q4 (Later-far): 150 features — aspirational.
#  Remaining features → "Later" (no slot assigned).
# ─────────────────────────────────────────────────────────────────────────────
CAPACITY = {"Q1": 15, "Q2": 35, "Q3": 80, "Q4": 150}

# High-priority threshold: only features with Final Priority Score ≥ 72 qualify.
HIGH_PRIORITY_THRESHOLD = 72.0

def generate_saas_features(num_records=100050):
    print(f"Starting generation of {num_records} unique feature requests...")

    # ── 1. Base lists for combinatorial feature name generation ──────────────
    verbs = [
        "Implement", "Optimize", "Enhance", "Integrate", "Automate",
        "Redesign", "Secure", "Scale", "Track", "Export", "Sync", "Streamline"
    ]
    components = [
        "SSO Login Authentication", "Advanced BI Analytics Dashboard",
        "WhatsApp Customer Notifications", "Google Calendar Sync Engine",
        "Offline Database Sync Mode", "API Rate Limiting & Gateway",
        "Multi-language Localization", "Smart AI Search & Recommendations",
        "PDF Invoice & Billing Generator", "Slack Team Collaboration Widget",
        "Dark Mode UI Theme", "CSV/XLSX Bulk Data Import Utility",
        "Custom Workflow Report Builder", "GDPR Audit Logging System",
        "Live Chat Support Bot", "Automated Email Campaign Builder",
        "Role-Based Access Control (RBAC)", "Real-time Usage Telemetry",
        "Payment Gateway Integration", "Mobile Push Notification Dispatcher",
        "Data Masking & Privacy Guard"
    ]
    subcomponents = [
        "using WebAuthn standards", "with biometric face-lock",
        "for premium enterprise users", "in real-time interactive charts",
        "with automated Excel export", "via Twilio SMS gateway",
        "for automatic user provisioning", "using local storage cache",
        "for compliance security auditing", "with customizable colors",
        "using drag-and-drop visual builder", "with AES-256 encryption",
        "for mobile screen responsiveness", "integrated with Slack webhooks",
        "using zero-knowledge proof", "using Stripe billing APIs",
        "with daily backup routines", "optimized for low latency"
    ]
    personas = [
        "for finance administrators", "for marketing operations",
        "for security analysts", "for customer support agents",
        "for sales executives", "for workspace owners",
        "for compliance auditors", "for database administrators",
        "for product managers", "for external clients"
    ]

    sources     = ["Customers", "Sales team", "Customer support", "Product team",
                   "Engineering team", "Management", "User reviews", "Competitor research"]
    segments    = ["Enterprise", "Mid-Market", "SMB", "Free-Tier", "Power Users"]
    pain_levels = ["Low", "Medium", "High", "Critical"]
    complexities = ["Low", "Medium", "High"]

    np.random.seed(42)

    # ── 2. Combinatorial name generation ─────────────────────────────────────
    print("Building unique feature metadata...")
    v_arr = np.random.choice(verbs,        size=num_records)
    c_arr = np.random.choice(components,   size=num_records)
    s_arr = np.random.choice(subcomponents, size=num_records)
    p_arr = np.random.choice(personas,     size=num_records)

    feature_names = [f"{v} {c} {s}" for v, c, s in zip(v_arr, c_arr, s_arr)]
    feature_descs = [
        f"Allow users to {v.lower()} their {c.lower()} {s} specifically tailored {p}."
        for v, c, s, p in zip(v_arr, c_arr, s_arr, p_arr)
    ]

    print("Deduplicating feature records...")
    df_temp = pd.DataFrame({"Name": feature_names, "Desc": feature_descs})
    dup_idx = df_temp[df_temp.duplicated(subset=["Name"])].index
    for i, idx in enumerate(dup_idx):
        df_temp.at[idx, "Name"] = f"{df_temp.at[idx, 'Name']} (v{i+2})"
        df_temp.at[idx, "Desc"] = f"{df_temp.at[idx, 'Desc']} (Revision {i+2})"

    # ── 3. Core attributes ────────────────────────────────────────────────────
    feature_ids     = [f"F-{i:06d}" for i in range(1, num_records + 1)]
    request_sources = np.random.choice(sources, size=num_records,
                                       p=[0.25, 0.15, 0.20, 0.10, 0.08, 0.07, 0.10, 0.05])
    customer_segs   = np.random.choice(segments, size=num_records,
                                       p=[0.30, 0.25, 0.20, 0.10, 0.15])

    # Number of customer requests — log-normal so values are meaningfully spread
    # (a handful of features dominate demand; most have moderate requests)
    num_requests = np.random.lognormal(mean=5.5, sigma=1.2, size=num_records).astype(int)
    num_requests = np.clip(num_requests, 1, 5000)

    customer_impact     = np.random.randint(1, 11, size=num_records)
    business_value      = np.random.randint(1, 11, size=num_records)
    strategic_alignment = np.random.randint(1, 11, size=num_records)
    pain_arr            = np.random.choice(pain_levels, size=num_records, p=[0.30, 0.35, 0.25, 0.10])

    # ── 4. RICE components — kept as transparent individual columns ───────────
    effort     = np.random.uniform(0.5, 12.0, size=num_records).round(1)
    confidence = np.random.choice([0.5, 0.8, 1.0], size=num_records, p=[0.20, 0.50, 0.30])

    # Reach: correlated with segment — Enterprise features reach fewer accounts
    # but each account is larger. We model raw user reach per deployment.
    reach_choices = [100, 500, 1000, 5000, 10000, 50000]
    reach = np.random.choice(reach_choices, size=num_records,
                             p=[0.15, 0.25, 0.30, 0.15, 0.10, 0.05])

    impact_score = customer_impact          # 1-10, maps to RICE "Impact"
    reach_score  = reach                    # raw user count
    rice_score   = ((reach_score * impact_score * confidence) / effort).round(2)

    dev_cost = (effort * 12000).round(2)    # $12k/dev-month
    dev_time = (effort * 4.3).round(1)      # weeks

    tech_complexity = np.random.choice(complexities, size=num_records, p=[0.40, 0.40, 0.20])
    tech_risk       = np.random.choice(complexities, size=num_records, p=[0.50, 0.35, 0.15])

    # ── 5. Revenue potential — traceable formula ──────────────────────────────
    # Opportunity = (Number of Requests) × (Revenue per customer by segment) × (Business Value weight)
    # Framed as "estimated opportunity" — not guaranteed revenue.
    rev_per_customer = {"Enterprise": 250, "Mid-Market": 100,
                        "SMB": 50, "Free-Tier": 0, "Power Users": 30}
    rev_base         = np.array([rev_per_customer[seg] for seg in customer_segs])
    revenue_potential = (num_requests * rev_base * (business_value / 5.0)).round(2)

    # ── 6. Kano classification (keyword-based) ────────────────────────────────
    kano_categories = []
    for name in df_temp["Name"]:
        n = name.lower()
        if any(w in n for w in ["sso", "authentication", "secure", "gdpr",
                                 "audit", "rbac", "privacy", "zero-knowledge"]):
            kano_categories.append("Basic")
        elif any(w in n for w in ["analytics", "dashboard", "report", "api",
                                   "telemetry", "export", "csv", "xlsx"]):
            kano_categories.append("Performance")
        elif any(w in n for w in ["ai", "recommendation", "smart", "chat",
                                   "bot", "dark mode", "automation", "whatsapp"]):
            kano_categories.append("Delighters")
        else:
            kano_categories.append("Indifferent")

    # ── 7. AI Sentiment — tied to pain severity + noise ───────────────────────
    pain_to_sentiment = {"Low": 0.45, "Medium": 0.10, "High": -0.40, "Critical": -0.75}
    sentiment_base    = np.array([pain_to_sentiment[p] for p in pain_arr])
    sentiment_noise   = np.random.uniform(-0.25, 0.25, size=num_records)
    ai_sentiment      = np.clip(sentiment_base + sentiment_noise, -1.0, 1.0).round(2)

    # ── 8. AI Demand Score — log-normalised requests + urgency (sentiment) ────
    # Scale: 0-100.  High requests + high pain → high demand.
    max_req         = num_requests.max()
    demand_req_part = (num_requests / max_req) * 65          # 65% weight on volume
    demand_sent_part = ((1 - ai_sentiment) / 2) * 35        # 35% weight on urgency
    ai_demand        = np.clip(demand_req_part + demand_sent_part, 0, 100).round(1)

    # ── 9. Kano priority multiplier ───────────────────────────────────────────
    kano_mult = {"Basic": 1.10, "Performance": 1.05, "Delighters": 1.0, "Indifferent": 0.80}
    kano_m    = np.array([kano_mult[k] for k in kano_categories])

    # ── 10. AI Priority Score (0-100) — CALIBRATED so distribution is spread ──
    # Components:
    #   Demand          25 pts  (0-100 normalised → 0-25)
    #   Strategic align 20 pts  (1-10 scale → 0-20)
    #   Business value  15 pts  (1-10 scale → 0-15)
    #   Confidence      15 pts  (0.5/0.8/1.0 → 7.5/12/15)
    #   Customer impact 15 pts  (1-10 → 0-15)
    #   Kano multiplier applied after
    #   Complexity pen  up to -10 pts
    #   Risk pen        up to  -8 pts
    # ──────────────────────────────────────────────────────────────────────────
    complexity_pen = {"Low": 0, "Medium": 5, "High": 10}
    risk_pen       = {"Low": 0, "Medium": 4, "High": 8}
    comp_pen_arr   = np.array([complexity_pen[c] for c in tech_complexity])
    risk_pen_arr   = np.array([risk_pen[r]       for r in tech_risk])

    raw_priority = (
        (ai_demand       / 100) * 25 +
        (strategic_alignment - 1) / 9 * 20 +
        (business_value - 1) / 9 * 15 +
        confidence * 15 +
        (customer_impact - 1) / 9 * 15 -
        (comp_pen_arr / 10) * 10 -
        (risk_pen_arr / 8)  * 8
    ) * kano_m

    ai_priority = np.clip(raw_priority, 0, 100).round(1)

    # ── 11. PM Override Rules & Final Priority ────────────────────────────────
    print("Executing Product Manager override logic...")
    pm_decisions   = []
    final_priorities = []

    for idx in range(num_records):
        ai_p      = float(ai_priority[idx])
        eff       = float(effort[idx])
        complex_v = tech_complexity[idx]
        risk_v    = tech_risk[idx]
        source    = request_sources[idx]
        align     = int(strategic_alignment[idx])
        rice_v    = float(rice_score[idx])
        kano_v    = kano_categories[idx]

        # CEO/Management mandate with high strategic alignment → force Approved
        if source == "Management" and align >= 8:
            decision = "Approved"
            fp = min(ai_p * 1.12, 100.0)

        # Very high effort + low RICE return → Postponed
        elif eff >= 10.0 and rice_v < 4000:
            decision = "Postponed"
            fp = ai_p * 0.55

        # High complexity AND high risk AND low AI priority → Rejected
        elif complex_v == "High" and risk_v == "High" and ai_p < 55:
            decision = "Rejected"
            fp = ai_p * 0.35

        # Indifferent Kano with low AI priority → Postponed (low value)
        elif kano_v == "Indifferent" and ai_p < 50:
            decision = "Postponed"
            fp = ai_p * 0.70

        # Genuinely high priority
        elif ai_p >= 70.0:
            decision = "Approved"
            fp = ai_p

        # Middle ground — needs more data or stakeholder alignment
        elif ai_p >= 48.0:
            decision = "Under Review"
            fp = ai_p

        # Low priority
        else:
            decision = "Postponed"
            fp = ai_p

        pm_decisions.append(decision)
        final_priorities.append(round(fp, 1))

    final_priorities = np.array(final_priorities)

    # ── 12. MoSCoW classification ─────────────────────────────────────────────
    print("Classifying features into MoSCoW categories...")
    moscow_categories = []
    for idx in range(num_records):
        fp  = final_priorities[idx]
        dec = pm_decisions[idx]
        if dec == "Rejected":
            moscow_categories.append("Won't Have for Now")
        elif fp >= 78.0 and dec == "Approved":
            moscow_categories.append("Must Have")
        elif fp >= 60.0:
            moscow_categories.append("Should Have")
        elif fp >= 40.0:
            moscow_categories.append("Could Have")
        else:
            moscow_categories.append("Won't Have for Now")

    # ── 13. Capacity-based Roadmap Quarter allocation ─────────────────────────
    # Sort all features by Final Priority Score descending and fill quarters
    # until capacity is exhausted. This ensures Q1 contains only the top 15,
    # Q2 next 35, etc. — reflecting real sprint/release capacity constraints.
    print("Allocating features to roadmap quarters by priority capacity...")
    indices_by_priority = np.argsort(-final_priorities)  # descending

    roadmap_quarters  = ["Later"] * num_records
    feature_statuses  = ["Backlog"] * num_records

    q1_budget = CAPACITY["Q1"]
    q2_budget = CAPACITY["Q2"]
    q3_budget = CAPACITY["Q3"]
    q4_budget = CAPACITY["Q4"]

    q1_count = q2_count = q3_count = q4_count = 0

    for idx in indices_by_priority:
        dec = pm_decisions[idx]
        mos = moscow_categories[idx]

        if dec == "Rejected":
            roadmap_quarters[idx] = "Later"
            feature_statuses[idx] = "Backlog"
            continue

        if mos == "Must Have" and q1_count < q1_budget:
            roadmap_quarters[idx] = "Q1"
            feature_statuses[idx] = "In Progress" if final_priorities[idx] >= 88 else "Planned"
            q1_count += 1
        elif mos in ("Must Have", "Should Have") and q2_count < q2_budget:
            roadmap_quarters[idx] = "Q2"
            feature_statuses[idx] = "Planned"
            q2_count += 1
        elif mos in ("Should Have", "Could Have") and q3_count < q3_budget:
            roadmap_quarters[idx] = "Q3"
            feature_statuses[idx] = "Planned"
            q3_count += 1
        elif mos == "Could Have" and q4_count < q4_budget:
            roadmap_quarters[idx] = "Q4"
            feature_statuses[idx] = "Planned"
            q4_count += 1
        else:
            roadmap_quarters[idx] = "Later"
            feature_statuses[idx] = "Backlog"

    # ── 14. Assemble DataFrame ────────────────────────────────────────────────
    df = pd.DataFrame({
        "Feature ID":                   feature_ids,
        "Feature Name":                 df_temp["Name"].values,
        "Feature Description":          df_temp["Desc"].values,
        "Request Source":               request_sources,
        "Customer Segment":             customer_segs,
        "Number of Customer Requests":  num_requests,
        "Customer Impact Score":        customer_impact,
        "Business Value Score":         business_value,
        "Revenue Potential":            revenue_potential,
        "Strategic Alignment Score":    strategic_alignment,
        "User Pain Severity":           pain_arr,
        "Development Effort":           effort,
        "Estimated Development Cost":   dev_cost,
        "Development Time":             dev_time,
        "Technical Complexity":         tech_complexity,
        "Technical Risk":               tech_risk,
        # RICE components — exposed individually for explainability
        "Reach Score":                  reach_score,
        "Impact Score":                 impact_score,
        "Confidence Score":             confidence,
        "RICE Score":                   rice_score,
        # AI scores
        "MoSCoW Category":              moscow_categories,
        "Kano Category":                kano_categories,
        "AI Sentiment Score":           ai_sentiment,
        "AI Demand Score":              ai_demand,
        "AI Priority Score":            ai_priority,
        "Final Priority Score":         final_priorities,
        # PM outputs
        "Product Manager Decision":     pm_decisions,
        "Roadmap Quarter":              roadmap_quarters,
        "Feature Status":               feature_statuses,
    })

    return df


# ─────────────────────────────────────────────────────────────────────────────
def main():
    os.makedirs("data/raw",       exist_ok=True)
    os.makedirs("data/processed", exist_ok=True)
    os.makedirs("docs",           exist_ok=True)

    # 1. Generate full dataset
    raw_df = generate_saas_features(num_records=100050)

    # 2. Save raw (input-only columns)
    raw_cols = [
        "Feature ID", "Feature Name", "Feature Description", "Request Source",
        "Customer Segment", "Number of Customer Requests", "Customer Impact Score",
        "Business Value Score", "Strategic Alignment Score", "User Pain Severity",
        "Development Effort", "Estimated Development Cost", "Development Time",
        "Technical Complexity", "Technical Risk", "Confidence Score",
        "Reach Score", "Impact Score"
    ]
    raw_path = "data/raw/feature_requests_raw.csv"
    print(f"Saving raw features to {raw_path}...")
    raw_df[raw_cols].to_csv(raw_path, index=False)
    print("Raw feature dataset saved successfully.")

    # 3. Save fully processed dataset
    processed_path = "data/processed/feature_requests_processed.csv"
    print(f"Saving fully processed features to {processed_path}...")
    raw_df.to_csv(processed_path, index=False)
    print("Processed feature dataset saved successfully.")

    # 4. Build dashboard JSON ─────────────────────────────────────────────────
    print("Generating dashboard JSON dataset (dashboard_data.json)...")

    total_requests       = int(raw_df.shape[0])
    high_priority_count  = int((raw_df["Final Priority Score"] >= HIGH_PRIORITY_THRESHOLD).sum())
    avg_rice             = float(raw_df["RICE Score"].mean())
    total_demand         = int(raw_df["Number of Customer Requests"].sum())

    # Revenue opportunity: sum of Approved features' estimated potential
    # Labelled as "estimated opportunity", not guaranteed revenue
    rev_opportunity = float(
        raw_df[raw_df["Product Manager Decision"] == "Approved"]["Revenue Potential"].sum()
    )

    # Segment revenue breakdown
    segment_revenue = raw_df.groupby("Customer Segment")["Revenue Potential"].sum().round(2).to_dict()

    # Sentiment distribution
    sentiment_groups = {
        "Negative (≤ -0.2)":    int((raw_df["AI Sentiment Score"] <= -0.2).sum()),
        "Neutral (-0.2 to 0.2)": int(((raw_df["AI Sentiment Score"] > -0.2) &
                                       (raw_df["AI Sentiment Score"] < 0.2)).sum()),
        "Positive (≥ 0.2)":     int((raw_df["AI Sentiment Score"] >= 0.2).sum()),
    }

    # High-priority pain signals: Approved features with negative sentiment
    pain_signals_df = raw_df[
        (raw_df["Product Manager Decision"] == "Approved") &
        (raw_df["AI Sentiment Score"] <= -0.2)
    ].sort_values("Final Priority Score", ascending=False).head(10)
    pain_signals = pain_signals_df[["Feature ID", "Feature Name",
                                    "AI Sentiment Score", "Final Priority Score"]].to_dict(orient="records")

    # Source breakdown
    source_counts = raw_df["Request Source"].value_counts().to_dict()

    # RICE distribution bins
    rice_bins = pd.cut(
        raw_df["RICE Score"],
        bins=[0, 1000, 5000, 10000, 50000, 100000, float("inf")],
        labels=["0-1K", "1K-5K", "5K-10K", "10K-50K", "50K-100K", "100K+"]
    )
    rice_distribution = rice_bins.value_counts().to_dict()

    # PM decision distribution (full dataset)
    pm_decision_counts = raw_df["Product Manager Decision"].value_counts().to_dict()

    # Kano distribution
    kano_distribution = raw_df["Kano Category"].value_counts().to_dict()

    # Roadmap quarter distribution (full dataset)
    quarter_distribution = raw_df["Roadmap Quarter"].value_counts().to_dict()

    # Filter options for slicers
    filter_options = {
        "customerSegments":  sorted(raw_df["Customer Segment"].unique().tolist()),
        "kanoCategories":    sorted(raw_df["Kano Category"].unique().tolist()),
        "requestSources":    sorted(raw_df["Request Source"].unique().tolist()),
        "roadmapQuarters":   sorted(raw_df["Roadmap Quarter"].unique().tolist()),
        "featureStatuses":   sorted(raw_df["Feature Status"].unique().tolist()),
    }

    # Top 1000 by Final Priority Score for the dashboard backlog panel
    top_1000 = (
        raw_df.sort_values("Final Priority Score", ascending=False)
        .head(1000)
        .to_dict(orient="records")
    )

    # ── Assemble final payload ────────────────────────────────────────────────
    dashboard_data = {
        "kpis": {
            "totalFeatureRequests": total_requests,
            "highPriorityCount":    high_priority_count,
            "highPriorityThreshold": HIGH_PRIORITY_THRESHOLD,
            "avgRiceScore":          round(avg_rice, 2),
            "customerDemandScore":   total_demand,
            "revenueOpportunity":    round(rev_opportunity, 2),
            "revenueNote":           "Estimated opportunity value based on approved features × segment revenue weight × business value. Not guaranteed revenue."
        },
        "charts": {
            "segmentRevenue":     segment_revenue,
            "sentimentGroups":    sentiment_groups,
            "sourceCounts":       source_counts,
            "riceDistribution":   rice_distribution,
            "pmDecisions":        pm_decision_counts,
            "kanoDistribution":   kano_distribution,
            "quarterDistribution": quarter_distribution,
        },
        "insights": {
            "painSignals": pain_signals,   # High-priority approved features with negative sentiment
        },
        "filterOptions": filter_options,
        "features":      top_1000,
    }

    # ── Write files ───────────────────────────────────────────────────────────
    json_path = "docs/dashboard_data.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(dashboard_data, f, indent=2)
    print(f"Dashboard JSON data exported successfully to {json_path}")

    # Also export docs/dashboard_data.js as offline/GitHub Pages fallback
    js_path = "docs/dashboard_data.js"
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("window.DASHBOARD_DATA = " + json.dumps(dashboard_data, indent=2) + ";\n")
    print(f"Dashboard JS data fallback exported successfully to {js_path}")

    # Synchronize root copies for root-level deployment flexibility
    with open("dashboard_data.json", "w", encoding="utf-8") as f:
        json.dump(dashboard_data, f, indent=2)
    with open("dashboard_data.js", "w", encoding="utf-8") as f:
        f.write("window.DASHBOARD_DATA = " + json.dumps(dashboard_data, indent=2) + ";\n")
    with open("data/processed/dashboard_data.json", "w", encoding="utf-8") as f:
        json.dump(dashboard_data, f, indent=2)

    print("Pipeline execution complete.")


if __name__ == "__main__":
    main()
