# NeoNutrition clinical safety update — validation notes

This change is a decision-support aid, not a validated prescribing protocol.

## Changes in this branch
- PN amino-acid maximum display now uses the same ceiling as `pnAaMax()`; it no longer shows a 4.0 g/kg/day ceiling for ELBW when the function's ceiling is 3.5.
- Automatic IV fluid allowance now deducts all actual enteral feeds, lipid and KVO, including trophic feeds and day-1 lipid. The previous toggles could undercount actual fluid input while the total-fluid display still counted those components.
- Added a metabolic monitoring panel with latest glucose, phosphate, potassium, magnesium, calcium, sample time and notes.
- The panel prompts serial electrolyte review for ELBW/SGA in the first week and glucose monitoring for LGA, maternal diabetes or active hypoglycaemia treatment. It intentionally does not apply universal biochemical cut-offs because neonatal reference ranges and refeeding definitions vary.

## Mandatory clinical validation before deployment
1. Verify all PN bag concentrations, electrolytes, energy factors and osmolarities with Hospital Miri pharmacy. The existing composition table is explicitly labelled as historical SGH September 2024 data.
2. Confirm the local definition of SGA/LGA and screening eligibility. Birth-size classification currently uses the app's Fenton 2025 table.
3. Confirm local refeeding monitoring frequency, laboratory thresholds, replacement protocols and escalation criteria with neonatology, pharmacy and laboratory teams.
4. Validate fluid calculations with enteral feeds 0, 10, 20, 40 mL/kg/day; lipid 0, 5, 10, 15 mL/kg/day; KVO 0 and non-zero; and DOL 1–5.
5. Validate term LGA/infant-of-diabetic-mother hypoglycaemia management against the current Malaysian Paediatric Protocols and local policy, including glucose sampling intervals, bolus/infusion steps, escalation concentrations, critical-sample timing and referral triggers.
6. Validate actual IV GIR independently: GIR (mg/kg/min) = dextrose concentration (mg/mL) × infusion rate (mL/h) ÷ [weight (kg) × 60]. Do not combine enteral carbohydrate with IV GIR.
7. Test cases:
   - ELBW 750 g, 26 weeks, DOL 1/3/5, starter then standard PN, lipid and trophic feeds.
   - SGA 1,200 g, 34 weeks, placental insufficiency, DOL 1–5 with serial phosphate/K/Mg/Ca trends.
   - Term LGA 4,200 g, 39 weeks, maternal diabetes, recurrent low glucose, D10 then concentration escalation and GIR above 8–10 mg/kg/min.
8. Run browser-based regression tests on iOS and desktop, including backup/restore, saved patient records, offline service-worker operation and handover generation.

## Known items not yet fully automated
- The panel records latest entered laboratory values but does not retain a longitudinal electrolyte/glucose trend or automatically classify refeeding syndrome.
- Persistent hypoglycaemia critical-sample workflow and treatment titration are reminders only, not an executable algorithm.
- PN calcium:phosphate compatibility calculations and separation of PN-only versus total (PN + enteral) mineral intake still require a dedicated review.
- The app's glucose delivery summary should be checked to ensure enteral carbohydrate is clearly separate from IV GIR in every output.
