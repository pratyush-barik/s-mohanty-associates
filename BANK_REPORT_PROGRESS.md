# Bank & FIS Valuation Report Templates — Progress Tracker

This document tracks all 60 Bank and Financial Institution report templates and subclasses in alphabetical order.

**Legend**:
- **Base Structure**: `✅ Created Base` | `⏳ Not Created`
- **Status**: `✅ Completed` | `🔨 In Progress` | `⏳ Not Started`

### 📊 Overall Status Summary

| :--- | :---: | :--- |
| **✅ Completed** | **16 templates** | Full interactive report draft builder UI + dedicated PDF renderer complete |
| **🔨 In Progress** | **60 templates** | Base structure created with draft UI components; dedicated PDF renderers implemented for most templates, while GIC, Grihum, HDB, IKF, ISFC, and Jana SFB currently fall back to `PDFBankRenderer` (`src/lib/pdf-bank-renderer.ts`) pending dedicated renderers |
| **⏳ Not Started** | **0 formats** | All formats have base components created |
| **Total Tracked** | **61 institutions** (77 formats) | Full coverage of Indian Banks & NBFCs |

---

| # | Bank / Organization | Subclass / Format | Base Structure | Status |
|---|---|---|---|---|
| **1** | **ADITYA BIRLA CAPITAL LTD** | | | |
| 1.1 | ADITYA BIRLA CAPITAL LTD | `MLAP` | ✅ Created Base | ✅ Completed |
| 1.2 | ADITYA BIRLA CAPITAL LTD | `STSL` | ✅ Created Base | ✅ Completed |
| **2** | **ADITYA BIRLA HOUSING FINANCE LTD** | | | |
| 2.1 | ADITYA BIRLA HOUSING FINANCE LTD | `HL-LAP` | ✅ Created Base | ✅ Completed |
| **3** | **ANNAPURNA MICRO FINANCE LTD** | `Standard` | ✅ Created Base | ✅ Completed |
| **4** | **ARKA FINANCE LTD** | `Standard` | ✅ Created Base | ✅ Completed |
| **5** | **ARTHAN FINANCE** | `Standard` | ✅ Created Base | ✅ Completed |
| **6** | **AU SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **7** | **AXIS BANK** | | | |
| 7.1 | AXIS BANK | `AGRI` | ✅ Created Base | ✅ Completed |
| 7.2 | AXIS BANK | `HL-LAP` | ✅ Created Base | ✅ Completed |
| 7.3 | AXIS BANK | `SBB` | ✅ Created Base | ✅ Completed |
| 7.4 | AXIS BANK | `SME` | ✅ Created Base | ✅ Completed |
| **8** | **AXIS FINANCE LTD** | `Standard` | ✅ Created Base | ✅ Completed |
| **9** | **AYE FINANCE LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **10** | **BAJAJ HOUSING FINANCE LTD** | `HL-LAP` | ✅ Created Base | ✅ Completed |
| **11** | **BANDHAN BANK** | | | |
| 11.1 | BANDHAN BANK | `HL-LAP` | ✅ Created Base | ✅ Completed |
| 11.2 | BANDHAN BANK | `SME` | ✅ Created Base | ✅ Completed |
| **12** | **BANK OF BARODA-BOB** | `Standard` | ✅ Created Base | ✅ Completed |
| **13** | **BANK OF INDIA-BOI** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **14** | **BANK OF MAHARASHTRA-BOM** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **15** | **CANARA BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **16** | **CANFIN HOMES LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **17** | **CHOLAMANDALAM INVESTMENT COMPANY LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **18** | **CLIX CAPITAL LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **19** | **DCB BANK** | | | |
| 19.1 | DCB BANK | `Desktop valuation format` | ✅ Created Base | 🔨 In Progress |
| 19.2 | DCB BANK | `HL-LAP-SME` | ✅ Created Base | 🔨 In Progress |
| **20** | **GIC HOUSING FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **21** | **GRIHUM HOUSING FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **22** | **HDB FINANCIAL SERVICES** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **23** | **HDFC BANK** | HL-LAP-BLG | ✅ Created Base | ✅ Completed |
| **24** | **ICICI BANK** | | | |
| 24.1 | ICICI BANK | `HL-LAP-BBG` | ✅ Created Base | 🔨 In Progress |
| 24.2 | ICICI BANK | `NPA` | ✅ Created Base | 🔨 In Progress |
| **25** | **IDBI BANK** | | | |
| 25.1 | IDBI BANK | `Land & Building` | ✅ Created Base | 🔨 In Progress |
| 25.2 | IDBI BANK | `Flat & Apartment` | ✅ Created Base | 🔨 In Progress |
| **26** | **IDFC FIRST BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **27** | **IKF FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **28** | **INDIAN BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **29** | **INDUSIND BANK** | | | |
| 29.1 | INDUSIND BANK | `HL-LAP` | ✅ Created Base | 🔨 In Progress |
| 29.2 | INDUSIND BANK | `BBG` | ✅ Created Base | 🔨 In Progress |
| **30** | **ISFC** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **31** | **JANA SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **32** | **KOTAK MAHINDRA BANK** | | | |
| 32.1 | KOTAK MAHINDRA BANK | `BUSINESS BANKING GROUP` | ✅ Created Base | 🔨 In Progress |
| 32.2 | KOTAK MAHINDRA BANK | `HL-LAP` | ✅ Created Base | 🔨 In Progress |
| **33** | **L&T FINANCIAL SERVICES** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **34** | **LIC HOUSING FINANCE LTD** | | | |
| 34.1 | LIC HOUSING FINANCE LTD | `NPA-DEFAULT CASES` | ✅ Created Base | 🔨 In Progress |
| 34.2 | LIC HOUSING FINANCE LTD | `PVR-1(SELF CONSTRUCTION-L & B)` | ✅ Created Base | 🔨 In Progress |
| 34.3 | LIC HOUSING FINANCE LTD | `PVR-2(FLAT-UNDERCONSTRUCTION)` | ✅ Created Base | 🔨 In Progress |
| 34.4 | LIC HOUSING FINANCE LTD | `PVR-3(LAP-RENNOVATION-BOTH L&B-FLAT)` | ✅ Created Base | 🔨 In Progress |
| 34.5 | LIC HOUSING FINANCE LTD | `PVR-4(LAND PURCHASE ONLY)` | ✅ Created Base | 🔨 In Progress |
| 34.6 | LIC HOUSING FINANCE LTD | `PVR-5 (SUBSEQUENT VALUATION REPORT)` | ✅ Created Base | 🔨 In Progress |
| **35** | **MAHINDRA FINANCE LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **36** | **MANAPPURAM HOUSING FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **37** | **NAVDHAN FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **38** | **NEO GROWTH** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **39** | **PNB HOUSING FINANCE LTD** | `HL-LAP` | ✅ Created Base | 🔨 In Progress |
| **40** | **POONAWALLA FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **41** | **PROTEUM FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **42** | **PUNJAB & SIND BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **43** | **PUNJAB NATIONAL BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **44** | **PURPLE FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **45** | **SAMUNNATI FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **46** | **SHRIRAM FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **47** | **SMFG INDIA-FULLERTON** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **48** | **STATE BANK OF INDIA-SBI** | | | |
| 48.1 | STATE BANK OF INDIA-SBI | `Flat & Apartment` | ✅ Created Base | 🔨 In Progress |
| 48.2 | STATE BANK OF INDIA-SBI | `Land & Building` | ✅ Created Base | 🔨 In Progress |
| **49** | **SURYODAY SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **50** | **SWARNA FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **51** | **TATA CAPITAL LTD** | `SME-BLG` | ✅ Created Base | 🔨 In Progress |
| **52** | **TATA HOUSING FINANCE LTD** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **53** | **UCO BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **54** | **UJJIVAN SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **55** | **UNION BANK OF INDIA-UBI** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **56** | **UNITY SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **57** | **UTKARSH SMALL FINANCE BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **58** | **VARTHANA FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **59** | **VISTAAR FINANCE** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **60** | **YES BANK** | `Standard` | ✅ Created Base | 🔨 In Progress |
| **61** | **KARUR VYSYA BANK LIMITED** | `Standard` | ✅ Created Base | 🔨 In Progress |

---

## 📁 Bank Report Builder Files Directory

### 1. Fully Completed Report Drafts (`✅ Completed`)
Templates with complete interactive report draft builder UI and full PDF renderers:

| # | Bank / Organization | Format / Key | Report Draft UI Component | PDF Renderer File | Status |
|---|---|---|---|---|---|
| **1.1** | ADITYA BIRLA CAPITAL LTD | `MLAP` | `src/app/portal/reports/[projectId]/banks/aditya-birla/AdityaBirlaCapitalMLAP.tsx` | `src/lib/banks/pdf-aditya-birla-mlap-renderer.ts` | ✅ Completed |
| **1.2** | ADITYA BIRLA CAPITAL LTD | `STSL` | `src/app/portal/reports/[projectId]/banks/aditya-birla/AdityaBirlaCapitalSTSL.tsx` | `src/lib/banks/pdf-aditya-birla-stsl-renderer.ts` | ✅ Completed |
| **2.1** | ADITYA BIRLA HOUSING FINANCE LTD | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/aditya-birla-housing/AdityaBirlaHousingHLLAP.tsx` | `src/lib/banks/pdf-aditya-birla-housing-renderer.ts` | ✅ Completed |
| **3** | ANNAPURNA MICRO FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/annapurna/AnnapurnaMicroFinance.tsx` | `src/lib/banks/pdf-annapurna-micro-finance-renderer.ts` | ✅ Completed |
| **4** | ARKA FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/arka/ArkaFinance.tsx` | `src/lib/banks/pdf-arka-finance-renderer.ts` | ✅ Completed |
| **5** | ARTHAN FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/arthan/ArthanFinance.tsx` | `src/lib/banks/pdf-arthan-finance-renderer.ts` | ✅ Completed |
| **7.1** | AXIS BANK | `AGRI` | `src/app/portal/reports/[projectId]/banks/axis/AxisAGRI.tsx` | `src/lib/banks/pdf-axis-agri-renderer.ts` | ✅ Completed |
| **7.2** | AXIS BANK | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/axis/AxisHLLAP.tsx` | `src/lib/banks/pdf-axis-hllap-renderer.ts` | ✅ Completed |
| **7.3** | AXIS BANK | `SBB` | `src/app/portal/reports/[projectId]/banks/axis/AxisSBB.tsx` | `src/lib/banks/pdf-axis-sbb-renderer.ts` | ✅ Completed |
| **7.4** | AXIS BANK | `SME` | `src/app/portal/reports/[projectId]/banks/axis/AxisSME.tsx` | `src/lib/banks/pdf-axis-sme-renderer.ts` | ✅ Completed |
| **8** | AXIS FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/axis-finance/AxisFinance.tsx` | `src/lib/banks/pdf-axis-finance-renderer.ts` | ✅ Completed |
| **10** | BAJAJ HOUSING FINANCE LTD | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/bajaj-housing/BajajHousingHLLAP.tsx` | `src/lib/banks/pdf-bajaj-housing-renderer.ts` | ✅ Completed |
| **11.1** | BANDHAN BANK | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/bandhan/BandhanHLLAP.tsx` | `src/lib/banks/pdf-bandhan-hllap-renderer.ts` | ✅ Completed |
| **11.2** | BANDHAN BANK | `SME` | `src/app/portal/reports/[projectId]/banks/bandhan/BandhanSME.tsx` | `src/lib/banks/pdf-bandhan-sme-renderer.ts` | ✅ Completed |
| **12** | BANK OF BARODA-BOB | `Standard` | `src/app/portal/reports/[projectId]/banks/bank-of-baroda/BankOfBaroda.tsx` | `src/lib/banks/pdf-bank-of-baroda-renderer.ts` | ✅ Completed |
| **23** | HDFC BANK | `HL-LAP-BLG` | `src/app/portal/reports/[projectId]/banks/hdfc/HDFCBankHLLAPBLG.tsx` (+ `HDFCSections.tsx`, `HDFCTypes.ts`) | `src/lib/banks/pdf-hdfc-bank-renderer.ts` | ✅ Completed |

### 2. Base Structure Completed (`✅ Created Base` — Builder In Progress)
Templates with base structure & draft UI files created, currently undergoing field customization or section buildout:

| # | Bank / Organization | Format / Key | Report Draft UI Component | PDF Renderer File | Status |
|---|---|---|---|---|---|
| **6** | AU SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/au-sfb/AUSmallFinanceBank.tsx` | `src/lib/banks/pdf-au-small-finance-bank-renderer.ts` | 🔨 In Progress |
| **9** | AYE FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/aye/AyeFinance.tsx` | `src/lib/banks/pdf-aye-finance-renderer.ts` | 🔨 In Progress |
| **13** | BANK OF INDIA-BOI | `Standard` | `src/app/portal/reports/[projectId]/banks/bank-of-india/BankOfIndia.tsx` | `src/lib/banks/pdf-bank-of-india-renderer.ts` | 🔨 In Progress |
| **14** | BANK OF MAHARASHTRA-BOM | `Standard` | `src/app/portal/reports/[projectId]/banks/bank-of-maharashtra/BankOfMaharashtra.tsx` | `src/lib/banks/pdf-bank-of-maharashtra-renderer.ts` | 🔨 In Progress |
| **15** | CANARA BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/canara/CanaraBank.tsx` | `src/lib/banks/pdf-canara-bank-renderer.ts` | 🔨 In Progress |
| **16** | CANFIN HOMES LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/canfin/CanFinHomes.tsx` | `src/lib/banks/pdf-canfin-homes-renderer.ts` | 🔨 In Progress |
| **17** | CHOLAMANDALAM INVESTMENT COMPANY LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/chola/CholaInvestment.tsx` | `src/lib/banks/pdf-chola-investment-renderer.ts` | 🔨 In Progress |
| **18** | CLIX CAPITAL LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/clix/ClixCapital.tsx` | `src/lib/banks/pdf-clix-capital-renderer.ts` | 🔨 In Progress |
| **19.1** | DCB BANK | `Desktop valuation format` | `src/app/portal/reports/[projectId]/banks/dcb/DCBDesktop.tsx` | `src/lib/banks/pdf-dcb-desktop-renderer.ts` | 🔨 In Progress |
| **19.2** | DCB BANK | `HL-LAP-SME` | `src/app/portal/reports/[projectId]/banks/dcb/DCBHLLAPSME.tsx` | `src/lib/banks/pdf-dcb-hl-lap-sme-renderer.ts` | 🔨 In Progress |
| **20** | GIC HOUSING FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/gic/GICHousing.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **21** | GRIHUM HOUSING FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/grihum/GrihumHousing.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **22** | HDB FINANCIAL SERVICES | `Standard` | `src/app/portal/reports/[projectId]/banks/hdb/HDBFinancial.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **24.1** | ICICI BANK | `HL-LAP-BBG` (`icici-hllap-bbg`) | `src/app/portal/reports/[projectId]/banks/icici/ICICIBankHLLAPBBG.tsx` | `src/lib/banks/pdf-icici-bank-hllap-bbg-renderer.ts` | 🔨 In Progress |
| **24.2** | ICICI BANK | `NPA` (`icici-npa`) | `src/app/portal/reports/[projectId]/banks/icici/ICICIBankNPA.tsx` | `src/lib/banks/pdf-icici-bank-npa-renderer.ts` | 🔨 In Progress |
| **25.1** | IDBI BANK | `Land & Building` / `BELOW 5CR` | `src/app/portal/reports/[projectId]/banks/idbi/IDBIBankBelow5CR.tsx` | `src/lib/banks/pdf-sbi-land-and-building-renderer.ts` | 🔨 In Progress |
| **25.2** | IDBI BANK | `Flat & Apartment` / `ABOVE 5CR` | `src/app/portal/reports/[projectId]/banks/idbi/IDBIBankAbove5CR.tsx` | `src/lib/banks/pdf-sbi-flat-and-apartment-renderer.ts` | 🔨 In Progress |
| **26** | IDFC FIRST BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/idfc/IDFCFirstBank.tsx` | `src/lib/banks/pdf-idfc-first-bank-renderer.ts` | 🔨 In Progress |
| **27** | IKF FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/ikf/IKFFinance.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **28** | INDIAN BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/indian-bank/IndianBank.tsx` | `src/lib/banks/pdf-indian-bank-renderer.ts` | 🔨 In Progress |
| **29.1** | INDUSIND BANK | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/indusind/IndusIndHLLAP.tsx` | `src/lib/banks/pdf-indusind-hllap-renderer.ts` | 🔨 In Progress |
| **29.2** | INDUSIND BANK | `BBG` | `src/app/portal/reports/[projectId]/banks/indusind/IndusIndBBG.tsx` | `src/lib/banks/pdf-indusind-bbg-renderer.ts` | 🔨 In Progress |
| **30** | ISFC | `Standard` | `src/app/portal/reports/[projectId]/banks/isfc/ISFC.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **31** | JANA SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/jana-sfb/JanaSmallFinanceBank.tsx` | `src/lib/pdf-bank-renderer.ts` *(Fallback via `BankReportBuilder.tsx`; dedicated renderer not yet created)* | 🔨 In Progress |
| **32.1** | KOTAK MAHINDRA BANK | `BUSINESS BANKING GROUP` (`kotak-bbg`) | `src/app/portal/reports/[projectId]/banks/kotak/KotakBBG.tsx` | `src/lib/banks/pdf-kotak-bbg-renderer.ts` | 🔨 In Progress |
| **32.2** | KOTAK MAHINDRA BANK | `HL-LAP` (5 Sub-Builders: Flat, Industrial, L&B, Resi-Comm, Vacant Land) | `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAP.tsx` (selector) + `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPFlat.tsx`, `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPIndustrial.tsx`, `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPLandAndBuilding.tsx`, `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPResiCumComm.tsx`, `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPVacantLand.tsx`, `src/app/portal/reports/[projectId]/banks/kotak/KotakHLLAPSections.tsx` | `src/lib/banks/pdf-kotak-hllap-base-renderer.ts`, `src/lib/banks/pdf-kotak-hllap-flat-renderer.ts`, `src/lib/banks/pdf-kotak-hllap-industrial-renderer.ts`, `src/lib/banks/pdf-kotak-hllap-land-building-renderer.ts`, `src/lib/banks/pdf-kotak-hllap-resi-comm-renderer.ts`, `src/lib/banks/pdf-kotak-hllap-vacant-land-renderer.ts` | 🔨 In Progress |
| **33** | L&T FINANCIAL SERVICES | `Standard` | `src/app/portal/reports/[projectId]/banks/lt/LTFinancialServices.tsx` | `src/lib/banks/pdf-lt-financial-services-renderer.ts` | 🔨 In Progress |
| **34.1** | LIC HOUSING FINANCE LTD | `NPA-DEFAULT CASES` | `src/app/portal/reports/[projectId]/banks/lic/LICNPA.tsx` | `src/lib/banks/pdf-lic-npa-renderer.ts` | 🔨 In Progress |
| **34.2** | LIC HOUSING FINANCE LTD | `PVR-1(SELF CONSTRUCTION-L & B)` | `src/app/portal/reports/[projectId]/banks/lic/LICPVR1.tsx` | `src/lib/banks/pdf-lic-pvr1-renderer.ts` | 🔨 In Progress |
| **34.3** | LIC HOUSING FINANCE LTD | `PVR-2(FLAT-UNDERCONSTRUCTION)` | `src/app/portal/reports/[projectId]/banks/lic/LICPVR2.tsx` | `src/lib/banks/pdf-lic-pvr2-renderer.ts` | 🔨 In Progress |
| **34.4** | LIC HOUSING FINANCE LTD | `PVR-3(LAP-RENNOVATION-BOTH L&B-FLAT)` | `src/app/portal/reports/[projectId]/banks/lic/LICPVR3.tsx` | `src/lib/banks/pdf-lic-pvr3-renderer.ts` | 🔨 In Progress |
| **34.5** | LIC HOUSING FINANCE LTD | `PVR-4(LAND PURCHASE ONLY)` | `src/app/portal/reports/[projectId]/banks/lic/LICPVR4.tsx` | `src/lib/banks/pdf-lic-pvr4-renderer.ts` | 🔨 In Progress |
| **34.6** | LIC HOUSING FINANCE LTD | `PVR-5 (SUBSEQUENT VALUATION REPORT)` | `src/app/portal/reports/[projectId]/banks/lic/LICPVR5.tsx` | `src/lib/banks/pdf-lic-pvr5-renderer.ts` | 🔨 In Progress |
| **35** | MAHINDRA FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/mahindra/MahindraFinance.tsx` | `src/lib/banks/pdf-mahindra-finance-renderer.ts` | 🔨 In Progress |
| **36** | MANAPPURAM HOUSING FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/manappuram/ManappuramHousing.tsx` | `src/lib/banks/pdf-manappuram-finance-renderer.ts` | 🔨 In Progress |
| **37** | NAVDHAN FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/navdhan/NavdhanFinance.tsx` | `src/lib/banks/pdf-navdhan-finance-renderer.ts` | 🔨 In Progress |
| **38** | NEO GROWTH | `Standard` | `src/app/portal/reports/[projectId]/banks/neo/NeoGrowth.tsx` | `src/lib/banks/pdf-neo-growth-renderer.ts` | 🔨 In Progress |
| **39** | PNB HOUSING FINANCE LTD | `HL-LAP` | `src/app/portal/reports/[projectId]/banks/pnb-housing/PNBHousingHLLAP.tsx` | `src/lib/banks/pdf-pnb-housing-renderer.ts` | 🔨 In Progress |
| **40** | POONAWALLA FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/poonawalla/PoonawallaFinance.tsx` | `src/lib/banks/pdf-poonawalla-finance-renderer.ts` | 🔨 In Progress |
| **41** | PROTEUM FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/protium/ProtiumFinance.tsx` | `src/lib/banks/pdf-protium-finance-renderer.ts` | 🔨 In Progress |
| **42** | PUNJAB & SIND BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/punjab-sind/PunjabSindBank.tsx` | `src/lib/banks/pdf-punjab-sind-bank-renderer.ts` | 🔨 In Progress |
| **43** | PUNJAB NATIONAL BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/punjab-national/PunjabNationalBank.tsx` | `src/lib/banks/pdf-punjab-national-bank-renderer.ts` | 🔨 In Progress |
| **44** | PURPLE FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/purple/PurpleFinance.tsx` | `src/lib/banks/pdf-purple-finance-renderer.ts` | 🔨 In Progress |
| **45** | SAMUNNATI FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/samunnati/SamunnatiFinance.tsx` | `src/lib/banks/pdf-samunnati-finance-renderer.ts` | 🔨 In Progress |
| **46** | SHRIRAM FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/shriram/ShriramFinance.tsx` | `src/lib/banks/pdf-shriram-finance-renderer.ts` | 🔨 In Progress |
| **47** | SMFG INDIA-FULLERTON | `Standard` | `src/app/portal/reports/[projectId]/banks/smfg/SMFGIndiaFullerton.tsx` | `src/lib/banks/pdf-smfg-india-fullerton-renderer.ts` | 🔨 In Progress |
| **48.1** | STATE BANK OF INDIA-SBI | `Flat & Apartment` | `src/app/portal/reports/[projectId]/banks/sbi/StateBankOfIndiaFlatAndApartment.tsx` | `src/lib/banks/pdf-sbi-flat-and-apartment-renderer.ts` | 🔨 In Progress |
| **48.2** | STATE BANK OF INDIA-SBI | `Land & Building` | `src/app/portal/reports/[projectId]/banks/sbi/StateBankOfIndiaLandAndBuilding.tsx` | `src/lib/banks/pdf-sbi-land-and-building-renderer.ts` | 🔨 In Progress |
| **49** | SURYODAY SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/suryoday/SuryodaySmallFinanceBank.tsx` | `src/lib/banks/pdf-suryoday-renderer.ts` | 🔨 In Progress |
| **50** | SWARNA FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/swarna/SwarnaFinance.tsx` | `src/lib/banks/pdf-swarna-finance-renderer.ts` | 🔨 In Progress |
| **51** | TATA CAPITAL LTD | `SME-BLG` | `src/app/portal/reports/[projectId]/banks/tata/TataCapitalSMEBLG.tsx` | `src/lib/banks/pdf-tata-capital-sme-blg-renderer.ts` | 🔨 In Progress |
| **52** | TATA HOUSING FINANCE LTD | `Standard` | `src/app/portal/reports/[projectId]/banks/tata-housing/TataHousingFinance.tsx` | `src/lib/banks/pdf-tata-housing-finance-renderer.ts` | 🔨 In Progress |
| **53** | UCO BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/uco/UCOBank.tsx` | `src/lib/banks/pdf-uco-bank-renderer.ts` | 🔨 In Progress |
| **54** | UJJIVAN SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/ujjivan/UjjivanSmallFinanceBank.tsx` | `src/lib/banks/pdf-ujjivan-renderer.ts` | 🔨 In Progress |
| **55** | UNION BANK OF INDIA-UBI | `Standard` | `src/app/portal/reports/[projectId]/banks/union-bank/UnionBankOfIndia.tsx` | `src/lib/banks/pdf-union-bank-of-india-renderer.ts` | 🔨 In Progress |
| **56** | UNITY SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/unity-sfb/UnitySmallFinanceBank.tsx` | `src/lib/banks/pdf-unity-sfb-renderer.ts` | 🔨 In Progress |
| **57** | UTKARSH SMALL FINANCE BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/utkarsh/UtkarshSmallFinanceBank.tsx` | `src/lib/banks/pdf-utkarsh-sfb-renderer.ts` | 🔨 In Progress |
| **58** | VARTHANA FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/varthana/VarthanaFinance.tsx` | `src/lib/banks/pdf-varthana-finance-renderer.ts` | 🔨 In Progress |
| **59** | VISTAAR FINANCE | `Standard` | `src/app/portal/reports/[projectId]/banks/vistaar/VistaarFinance.tsx` | `src/lib/banks/pdf-vistaar-finance-renderer.ts` | 🔨 In Progress |
| **60** | YES BANK | `Standard` | `src/app/portal/reports/[projectId]/banks/yes-bank/YesBank.tsx` | `src/lib/banks/pdf-yes-bank-renderer.ts` | 🔨 In Progress |
| **61** | KARUR VYSYA BANK LIMITED | `Standard` | `src/app/portal/reports/[projectId]/banks/karur-vysya/KarurVysyaBank.tsx` | `src/lib/banks/pdf-karur-vysya-renderer.ts` | 🔨 In Progress |

---

### 📝 Active Implementation Notes

- **ISFC (Indian School Finance Company) (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/isfc/ISFC.tsx` — **🔨 In Progress** (Sections 1 through 7 custom draft UI implemented with dedicated container palettes: Section 1 VALUATION OF IMMOVABLE PROPERTY [`#f5f5f5`], Section 2 APPLICATION DETAILS [`#e3f2fd`], Section 3 TECHNICAL DETAILS [`#e8f5e9`], Section 4 COMPLETION STATUS [`#fffde7`], Section 5 VALUATION [`#f3e5f5`], Section 6 NET MORTGAGABLE VALUATION [`#e0f7fa`], Section 7 DECLARATION [`#f1f8e9`]).
  - **PDF Renderer**: Currently falls back to `src/lib/pdf-bank-renderer.ts` via `BankReportBuilder.tsx` — **🔨 In Progress** (Dedicated ISFC renderer not yet created).
- **IKF Finance (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/ikf/IKFFinance.tsx` — **🔨 In Progress** (Sections 1 through 8 custom draft UI implemented with dedicated container palettes: Section 1 VALUATION REPORT, Section 2 DETAILS OF STRUCTURE AND SPECIFICATIONS, Section 3 DETAILS FOR THE PROPERTY UNDER REFERENCE, Section 4 NDMA Parameters, Section 5 ESG Monitoring Parameters, Section 6 CONCLUSION AND VALUATION OF THE PROPERTY, Section 7 Other Critical Check - Points, Section 8 NOTE & Declaration).
  - **PDF Renderer**: Currently falls back to `src/lib/pdf-bank-renderer.ts` via `BankReportBuilder.tsx` — **🔨 In Progress** (Dedicated IKF renderer not yet created).
- **HDB Financial Services (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/hdb/HDBFinancial.tsx` — **🔨 In Progress**.
  - **PDF Renderer**: Currently falls back to `src/lib/pdf-bank-renderer.ts` via `BankReportBuilder.tsx` — **🔨 In Progress** (Dedicated HDB renderer not yet created).
- **Jana Small Finance Bank (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/jana-sfb/JanaSmallFinanceBank.tsx` — **🔨 In Progress** (Sections 1 through 11 custom draft UI components implemented with customized container palettes, lock UIs, and calculations).
  - **PDF Renderer**: Currently falls back to `src/lib/pdf-bank-renderer.ts` via `BankReportBuilder.tsx` — **🔨 In Progress** (Dedicated Jana SFB renderer not yet created).
- **Poonawalla Finance (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/poonawalla/PoonawallaFinance.tsx` — **🔨 In Progress** (Sections 1 through 13 custom draft UI implemented with dedicated container palettes: Section 1 VALUATION OF IMMOVABLE PROPERTY [`#e3f2fd`], Section 2 VALUE OF THE PROPERTY [`#e8f5e9`], Section 3 PURPOSE OF VALUATION [`#fffde7`], Section 4 PREPARED BY [`#fff3e0`], Section 5 SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS [`#e0f2f1`], Section 6 Boundaries as Per Documents & Site [`#e0f7fa` & `#ffebee`], Section 7 Building details [`#fce4ec` & `#f3e5f5`], Section 8 Floor Wise Area [`#e8eaf6` & `#fff8e1`], Section 9 Description of Constructed Area and Rates [`#ffe0b2` & `#ede7f6`], Section 10 Value of Extra Amenities [`#e6f9f0` & `#f9fbe7`], Section 11 FLOORWISE DETAILS OF USAGE OF PROPERTY [`#e1f5fe`], Section 12 REMARKS [`#fff9c4`], Section 13 Declaration [`#fce4e4`]).
  - **Dedicated PDF Renderer**: `src/lib/banks/pdf-poonawalla-finance-renderer.ts` — **🔨 In Progress** (Undergoing section/field verification).
- **Protium Finance (Proteum) (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/protium/ProtiumFinance.tsx` — **🔨 In Progress** (Undergoing section/field verification).
  - **Dedicated PDF Renderer**: `src/lib/banks/pdf-protium-finance-renderer.ts` — **🔨 In Progress** (Undergoing section/field verification).
- **Manappuram Home Finance Ltd (`Standard`)**:
  - **Report Draft UI**: `src/app/portal/reports/[projectId]/banks/manappuram/ManappuramHousing.tsx` — **🔨 In Progress** (Sections 1 through 11 custom draft UI with two-column layout, Parts A..F valuation breakdown, NDMA parameters, and attachment suites).
  - **Dedicated PDF Renderer**: `src/lib/banks/pdf-manappuram-finance-renderer.ts` — **🔨 In Progress** (Dedicated renderer with two-column details, tabular Parts A..F, NDMA table, Checklist, Remarks & Notes).



- **Universal Reference Standardization & State Normalization**:
  - All 78 bank report builders have been audited in sequential order.
  - State initialization strictly follows the single-pass declarative pattern `const d = { ...(rawInitialFields || {}), refNo: rawInitialFields?.refNo || projectCode || '' };`.
  - All firm reference inputs are locked (`disabled={true} readOnly={true}`) with standard placeholder `"SMA-YYYY/MM-NNNN"`.
  - Redundant bank keys (`caseRefNo`, `proposalNo`, `referenceNo`, `fileRefNo`) and bank prefixes (`SMA/`, `SAM/`, `PRPL-`) are completely purged.
  - All PDF download filenames are sanitized via `sanitizeFilenameCode(...)`.
