"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { saveReportDraft } from "@/app/actions/project";
import ReportSetupWizard from "./ReportSetupWizard";
import { decodeHtmlEntitiesDeep } from "@/lib/html-entities";

// Loading skeleton shown while a builder chunk is being fetched
function BuilderSkeleton() {
  return (
    <div className="w-full space-y-6 animate-pulse">
      <div className="h-10 bg-gray-200 rounded-lg w-1/3" />
      <div className="h-6 bg-gray-100 rounded w-2/3" />
      <div className="space-y-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-14 bg-gray-100 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

// Core builders — lazy loaded (only the one the user needs gets fetched)
const GeneralReportBuilder = dynamic(() => import("./GeneralReportBuilder"), {
  loading: () => <BuilderSkeleton />,
});
const IBBIReportBuilder = dynamic(() => import("./IBBIReportBuilder"), {
  loading: () => <BuilderSkeleton />,
});
const IncomeTaxReportBuilder = dynamic(() => import("./IncomeTaxReportBuilder"), {
  loading: () => <BuilderSkeleton />,
});
const BankReportBuilder = dynamic(() => import("./BankReportBuilder"), {
  loading: () => <BuilderSkeleton />,
});

interface BuilderSelectorProps {
  initialFields: any;
  projectId: string;
  projectCode: string;
  status: string;
  userRole: string;
  bucketImages: any[];
  builderQuery?: string;
  prefill: {
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    propertyAddress?: string;
    propertyType?: string;
    purpose?: string;
    fieldEmployees?: any[];
    reportEmployeeName?: string;
    initiationDate?: string;
    inspectionDate?: string;
    fieldVisitDate?: string;
    firstFieldAgentName?: string;
  };
}

type BuilderType = "wizard" | "general" | "ibbi" | "income_tax" | "bank";

// Dynamic map for lazy-loading individual bank builders on demand
const BANK_BUILDER_MAP: Record<string, any> = {
  // Aditya Birla
  'ADITYA BIRLA CAPITAL LTD::STSL': dynamic(() => import('./banks/aditya-birla/AdityaBirlaCapitalSTSL')),
  'ADITYA BIRLA CAPITAL LTD::MLAP': dynamic(() => import('./banks/aditya-birla/AdityaBirlaCapitalMLAP')),
  'ADITYA BIRLA CAPITAL LTD': dynamic(() => import('./banks/aditya-birla/AdityaBirlaCapitalSTSL')),
  'ADITYA BIRLA HOUSING FINANCE LTD::HL-LAP': dynamic(() => import('./banks/aditya-birla-housing/AdityaBirlaHousingHLLAP')),
  'ADITYA BIRLA HOUSING FINANCE LTD': dynamic(() => import('./banks/aditya-birla-housing/AdityaBirlaHousingHLLAP')),

  // Annapurna, Arka, Arthan, AU
  'ANNAPURNA MICRO FINANCE LTD': dynamic(() => import('./banks/annapurna/AnnapurnaMicroFinance')),
  'ARKA FINANCE LTD': dynamic(() => import('./banks/arka/ArkaFinance')),
  'ARTHAN FINANCE': dynamic(() => import('./banks/arthan/ArthanFinance')),
  'AU SMALL FINANCE BANK': dynamic(() => import('./banks/au-sfb/AUSmallFinanceBank')),
  'AU BANK': dynamic(() => import('./banks/au-sfb/AUSmallFinanceBank')),

  // Axis
  'AXIS BANK::AGRI': dynamic(() => import('./banks/axis/AxisAGRI')),
  'AXIS BANK::HL-LAP': dynamic(() => import('./banks/axis/AxisHLLAP')),
  'AXIS BANK::SBB': dynamic(() => import('./banks/axis/AxisSBB')),
  'AXIS BANK::SME': dynamic(() => import('./banks/axis/AxisSME')),
  'AXIS BANK': dynamic(() => import('./banks/axis/AxisHLLAP')),
  'AXIS FINANCE LTD': dynamic(() => import('./banks/axis-finance/AxisFinance')),

  // Aye
  'AYE FINANCE LTD': dynamic(() => import('./banks/aye/AyeFinance')),
  'AYE FINANCE': dynamic(() => import('./banks/aye/AyeFinance')),
  'AYE FINANCE PVT. LTD.': dynamic(() => import('./banks/aye/AyeFinance')),
  'AYE FINANCE PVT LTD': dynamic(() => import('./banks/aye/AyeFinance')),
  'AYE': dynamic(() => import('./banks/aye/AyeFinance')),
  'AVE FINANCE LTD': dynamic(() => import('./banks/aye/AyeFinance')), // Backward compatibility alias

  // Bajaj & Bandhan
  'BAJAJ HOUSING FINANCE LTD::HL-LAP': dynamic(() => import('./banks/bajaj-housing/BajajHousingHLLAP')),
  'BAJAJ HOUSING FINANCE LTD': dynamic(() => import('./banks/bajaj-housing/BajajHousingHLLAP')),
  'BANDHAN BANK::HL-LAP': dynamic(() => import('./banks/bandhan/BandhanHLLAP')),
  'BANDHAN BANK::SME': dynamic(() => import('./banks/bandhan/BandhanSME')),
  'BANDHAN BANK': dynamic(() => import('./banks/bandhan/BandhanHLLAP')),

  // BOB, BOI, BOM
  'BANK OF BARODA': dynamic(() => import('./banks/bank-of-baroda/BankOfBaroda')),
  'BANK OF BARODA-BOB': dynamic(() => import('./banks/bank-of-baroda/BankOfBaroda')),
  'BANK OF INDIA': dynamic(() => import('./banks/bank-of-india/BankOfIndia')),
  'BANK OF INDIA-BOI': dynamic(() => import('./banks/bank-of-india/BankOfIndia')),
  'BANK OF MAHARASHTRA': dynamic(() => import('./banks/bank-of-maharashtra/BankOfMaharashtra')),
  'BANK OF MAHARASHTRA-BOM': dynamic(() => import('./banks/bank-of-maharashtra/BankOfMaharashtra')),

  // Canara, CanFin, Chola, Clix
  'CANARA BANK': dynamic(() => import('./banks/canara/CanaraBank')),
  'CANFIN HOMES LTD': dynamic(() => import('./banks/canfin/CanFinHomes')),
  'CHOLAMANDALAM INVESTMENT COMPANY LTD': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CHOLAMANDALAM INVESTMENT FINANCE CO PVT LTD': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CHOLAMANDALAM INVESTMENT AND FINANCE COMPANY LTD': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CHOLAMANDALAM': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CHOLA': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CHOLA INVESTMENT': dynamic(() => import('./banks/chola/CholaInvestment')),
  'CLIX CAPITAL LTD': dynamic(() => import('./banks/clix/ClixCapital')),

  // DCB
  'DCB BANK::Desktop valuation format': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB BANK::Desktop': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB BANK::POST DISBURSAL VALUATION REPORT': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB BANK LIMITED::Desktop valuation format': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB BANK LIMITED::Desktop': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB::Desktop valuation format': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB::Desktop': dynamic(() => import('./banks/dcb/DCBDesktop')),
  'DCB BANK::HL-LAP-SME': dynamic(() => import('./banks/dcb/DCBHLLAPSME')),
  'DCB BANK': dynamic(() => import('./banks/dcb/DCBHLLAPSME')),
  'DCB BANK LIMITED': dynamic(() => import('./banks/dcb/DCBHLLAPSME')),
  'DCB BANK LIMITED::HL-LAP-SME': dynamic(() => import('./banks/dcb/DCBHLLAPSME')),
  'DCB': dynamic(() => import('./banks/dcb/DCBHLLAPSME')),

  // GIC, Griham, HDB, HDFC
  'GIC HOUSING FINANCE': dynamic(() => import('./banks/gic/GICHousing')),
  'GRIHUM HOUSING FINANCE': dynamic(() => import('./banks/grihum/GrihumHousing')),
  'GRIHAM HOUSING FINANCE': dynamic(() => import('./banks/grihum/GrihumHousing')),
  'HDB FINANCIAL SERVICES': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDB FINANCIAL SERVICES LTD': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDB FINANCIAL SERVICES LIMITED': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDB FINANCIAL': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDB': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDBFS': dynamic(() => import('./banks/hdb/HDBFinancial')),
  'HDFC BANK::HL-LAP-BLG': dynamic(() => import('./banks/hdfc/HDFCBankHLLAPBLG')),
  'HDFC BANK': dynamic(() => import('./banks/hdfc/HDFCBankHLLAPBLG')),

  // ICICI
  'ICICI BANK::HL-LAP-BBG': dynamic(() => import('./banks/icici/ICICIBankHLLAPBBG')),
  'ICICI BANK::NPA': dynamic(() => import('./banks/icici/ICICIBankNPA')),
  'ICICI BANK': dynamic(() => import('./banks/icici/ICICIBankHLLAPBBG')),

  // IDBI, IDFC, IKF, Indian, IndusInd, ISFC, Jana
  'IDBI BANK::BELOW 5CR': dynamic(() => import('./banks/idbi/IDBIBankBelow5CR')),
  'IDBI BANK::ABOVE 5CR': dynamic(() => import('./banks/idbi/IDBIBankAbove5CR')),
  'IDBI BANK::Land & Building': dynamic(() => import('./banks/idbi/IDBIBankBelow5CR')),
  'IDBI BANK::Flat & Apartment': dynamic(() => import('./banks/idbi/IDBIBankAbove5CR')),
  'IDBI BANK': dynamic(() => import('./banks/idbi/IDBIBankBelow5CR')),
  'IDFC FIRST BANK': dynamic(() => import('./banks/idfc/IDFCFirstBank')),
  'IKF FINANCE': dynamic(() => import('./banks/ikf/IKFFinance')),
  'INDIAN BANK': dynamic(() => import('./banks/indian-bank/IndianBank')),
  'INDIAN BANK-IB': dynamic(() => import('./banks/indian-bank/IndianBank')),
  'INDUSIND BANK::HL-LAP': dynamic(() => import('./banks/indusind/IndusIndHLLAP')),
  'INDUSIND BANK::BBG': dynamic(() => import('./banks/indusind/IndusIndBBG')),
  'INDUSIND BANK': dynamic(() => import('./banks/indusind/IndusIndHLLAP')),
  'ISFC': dynamic(() => import('./banks/isfc/ISFC')),
  'JANA SMALL FINANCE BANK': dynamic(() => import('./banks/jana-sfb/JanaSmallFinanceBank')),

  // Karur Vysya Bank
  'KARUR VYSYA BANK': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),
  'KARUR VYSYA BANK LIMITED': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),
  'KARUR VYASYA': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),
  'KARUR VYASYA BANK': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),
  'KARUR VYASYA BANK LIMITED': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),
  'KVB': dynamic(() => import('./banks/karur-vysya/KarurVysyaBank')),

  // Kotak & L&T
  'KOTAK MAHINDRA BANK::BUSINESS BANKING GROUP': dynamic(() => import('./banks/kotak/KotakBBG')),
  'KOTAK MAHINDRA BANK::HL-LAP': dynamic(() => import('./banks/kotak/KotakHLLAP')),
  'KOTAK MAHINDRA BANK::HL-LAP - Flat / Apartment': dynamic(() => import('./banks/kotak/KotakHLLAPFlat')),
  'KOTAK MAHINDRA BANK::HL-LAP - Industrial Property': dynamic(() => import('./banks/kotak/KotakHLLAPIndustrial')),
  'KOTAK MAHINDRA BANK::HL-LAP - Land & Building': dynamic(() => import('./banks/kotak/KotakHLLAPLandAndBuilding')),
  'KOTAK MAHINDRA BANK::HL-LAP - Residential cum Commercial': dynamic(() => import('./banks/kotak/KotakHLLAPResiCumComm')),
  'KOTAK MAHINDRA BANK::HL-LAP - Vacant Land': dynamic(() => import('./banks/kotak/KotakHLLAPVacantLand')),
  'KOTAK MAHINDRA BANK': dynamic(() => import('./banks/kotak/KotakHLLAP')),
  'KOTAK': dynamic(() => import('./banks/kotak/KotakHLLAP')),
  'KOTAK BANK': dynamic(() => import('./banks/kotak/KotakHLLAP')),
  'L&T FINANCIAL SERVICES': dynamic(() => import('./banks/lt/LTFinancialServices')),

  // LIC
  'LIC HOUSING FINANCE LTD::NPA-DEFAULT CASES': dynamic(() => import('./banks/lic/LICNPA')),
  'LIC HOUSING FINANCE LTD::PVR-1(SELF CONSTRUCTION-L & B)': dynamic(() => import('./banks/lic/LICPVR1')),
  'LIC HOUSING FINANCE LTD::PVR-1(SELF CONSTRUCTIONLA-L & B)': dynamic(() => import('./banks/lic/LICPVR1')),
  'LIC HOUSING FINANCE LTD::PVR-2(FLAT-UNDERCONSTRUCTION)': dynamic(() => import('./banks/lic/LICPVR2')),
  'LIC HOUSING FINANCE LTD::PVR-3(LAP-RENNOVATION-BOTH L&B-FLAT)': dynamic(() => import('./banks/lic/LICPVR3')),
  'LIC HOUSING FINANCE LTD::PVR-4(LAND PURCHASE ONLY)': dynamic(() => import('./banks/lic/LICPVR4')),
  'LIC HOUSING FINANCE LTD::PVR-4(LAND PURCHSASE ONLY)': dynamic(() => import('./banks/lic/LICPVR4')),
  'LIC HOUSING FINANCE LTD::PVR-5 (SUBSEQUENT VALUATION REPORT)': dynamic(() => import('./banks/lic/LICPVR5')),
  'LIC HOUSING FINANCE LTD': dynamic(() => import('./banks/lic/LICPVR1')),

  // Mahindra, Manappuram, Navdhan, Neo, PNB Housing, Poonawalla, Proteum, Punjab & Sind, PNB, Purple
  'MAHINDRA FINANCE LTD': dynamic(() => import('./banks/mahindra/MahindraFinance')),
  'MANAPPURAM HOUSING FINANCE': dynamic(() => import('./banks/manappuram/ManappuramHousing')),
  'NAVDHAN FINANCE': dynamic(() => import('./banks/navdhan/NavdhanFinance')),
  'NEO GROWTH': dynamic(() => import('./banks/neo/NeoGrowth')),
  'PNB HOUSING FINANCE LTD::HL-LAP': dynamic(() => import('./banks/pnb-housing/PNBHousingHLLAP')),
  'PNB HOUSING FINANCE LTD': dynamic(() => import('./banks/pnb-housing/PNBHousingHLLAP')),
  'POONAWALLA FINANCE': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'POONAWALLA FINCORP': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'POONAWALLA FINCORP LTD': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'POONAWALLA FINCORP LIMITED': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'POONAWALA': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'POONAWALA FINANCE': dynamic(() => import('./banks/poonawalla/PoonawallaFinance')),
  'PROTIUM FINANCE': dynamic(() => import('./banks/protium/ProtiumFinance')),
  'PROTEUM FINANCE': dynamic(() => import('./banks/protium/ProtiumFinance')),
  'PROTIUM FINANCE LIMITED': dynamic(() => import('./banks/protium/ProtiumFinance')),
  'PUNJAB & SIND BANK': dynamic(() => import('./banks/punjab-sind/PunjabSindBank')),
  'PUNJAB AND SIND BANK': dynamic(() => import('./banks/punjab-sind/PunjabSindBank')),
  'PUNJAB & SIND BANK-PSB': dynamic(() => import('./banks/punjab-sind/PunjabSindBank')),
  'PUNJAB AND SIND BANK-PSB': dynamic(() => import('./banks/punjab-sind/PunjabSindBank')),
  'PSB': dynamic(() => import('./banks/punjab-sind/PunjabSindBank')),
  'PUNJAB NATIONAL BANK': dynamic(() => import('./banks/punjab-national/PunjabNationalBank')),
  'PUNJAB NATIONAL BANK-PNB': dynamic(() => import('./banks/punjab-national/PunjabNationalBank')),
  'PNB': dynamic(() => import('./banks/punjab-national/PunjabNationalBank')),
  'PURPLE FINANCE': dynamic(() => import('./banks/purple/PurpleFinance')),


  // Direct Format Keys
  'BELOW 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'ABOVE 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'Flat & Apartment': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'Land & Building': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),

  // Sammunati, SBI, Shriram, SMFG, Suryoday, Swarna
  'SAMUNNATI FINANCE': dynamic(() => import('./banks/samunnati/SamunnatiFinance')),
  'SAMMUNATI FINANCE': dynamic(() => import('./banks/samunnati/SamunnatiFinance')),
  // State Bank of India (SBI) - Flat & Apartment / Above 5CR
  'STATE BANK OF INDIA-SBI::ABOVE 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'STATE BANK OF INDIA-SBI::Flat & Apartment': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'STATE BANK OF INDIA::ABOVE 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'STATE BANK OF INDIA::Flat & Apartment': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'SBI::ABOVE 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'SBI::Flat & Apartment': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),

  // State Bank of India (SBI) - Land & Building / Below 5CR
  'STATE BANK OF INDIA-SBI::BELOW 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'STATE BANK OF INDIA-SBI::Land & Building': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'STATE BANK OF INDIA::BELOW 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'STATE BANK OF INDIA::Land & Building': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'SBI::BELOW 5CR': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),
  'SBI::Land & Building': dynamic(() => import('./banks/sbi/StateBankOfIndiaLandAndBuilding')),

  // SBI Root Fallbacks
  'STATE BANK OF INDIA-SBI': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'STATE BANK OF INDIA': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'SBI': dynamic(() => import('./banks/sbi/StateBankOfIndiaFlatAndApartment')),
  'SHRIRAM FINANCE': dynamic(() => import('./banks/shriram/ShriramFinance')),
  'SMFG INDIA-FULLERTON': dynamic(() => import('./banks/smfg/SMFGIndiaFullerton')),
  'SURYODAY SMALL FINANCE BANK': dynamic(() => import('./banks/suryoday/SuryodaySmallFinanceBank')),
  'SURYODAY SMALL FINANCE BANK LIMITED': dynamic(() => import('./banks/suryoday/SuryodaySmallFinanceBank')),
  'SWARNA FINANCE': dynamic(() => import('./banks/swarna/SwarnaFinance')),

  // Tata, UCO, Ujjivan, UBI, Unity, Utkarsh, Varthana, Vistaar, Yes
  'TATA CAPITAL LTD::SME-BLG': dynamic(() => import('./banks/tata/TataCapitalSMEBLG')),
  'TATA CAPITAL LTD': dynamic(() => import('./banks/tata/TataCapitalSMEBLG')),
  'TATA HOUSING FINANCE LTD': dynamic(() => import('./banks/tata-housing/TataHousingFinance')),
  'UCO BANK': dynamic(() => import('./banks/uco/UCOBank')),
  'UJJIVAN SMALL FINANCE BANK': dynamic(() => import('./banks/ujjivan/UjjivanSmallFinanceBank')),
  'UNION BANK OF INDIA': dynamic(() => import('./banks/union-bank/UnionBankOfIndia')),
  'UNION BANK OF INDIA-UBI': dynamic(() => import('./banks/union-bank/UnionBankOfIndia')),
  'UNION BANK': dynamic(() => import('./banks/union-bank/UnionBankOfIndia')),
  'UBI': dynamic(() => import('./banks/union-bank/UnionBankOfIndia')),
  'UNITY SMALL FINANCE BANK': dynamic(() => import('./banks/unity-sfb/UnitySmallFinanceBank')),
  'UTKARSH SMALL FINANCE BANK': dynamic(() => import('./banks/utkarsh/UtkarshSmallFinanceBank')),
  'VARTHANA FINANCE': dynamic(() => import('./banks/varthana/VarthanaFinance')),
  'VISTAAR FINANCE': dynamic(() => import('./banks/vistaar/VistaarFinance')),
  'YES BANK': dynamic(() => import('./banks/yes-bank/YesBank')),
};

export default function BuilderSelector({
  initialFields,
  projectId,
  projectCode,
  status,
  userRole,
  bucketImages,
  builderQuery,
  prefill,
}: BuilderSelectorProps) {
  const searchParams = useSearchParams();
  const initialBuilder = builderQuery || searchParams.get("builder");

  const resolveBuilderType = (fields: any, queryParam?: string | null): BuilderType => {
    if (fields?.organisationTemplate === "INCOME_TAX" || queryParam === "INCOME_TAX") return "income_tax";
    if (fields?.organisationTemplate === "IBBI_IVS" || queryParam === "IBBI_IVS") return "ibbi";
    if (fields?.clientType === "organisation" && fields?.organisationTemplate) {
      return "bank";
    }
    if (queryParam && !["INCOME_TAX", "IBBI_IVS", "BANK", "bank", "general", "wizard"].includes(queryParam)) {
      return "bank";
    }
    if (fields?.clientType === "individual") {
      return "general";
    }
    // Safe data migration fallback:
    // If fields contains pre-existing filled report data (ownerName, propertyAddress, etc.)
    // but lacks explicit clientType:
    if (fields?.organisationTemplate) {
      return "bank";
    }
    if (fields?.ownerName || fields?.propertyAddress || fields?.propertyType || fields?.documentHolderName) {
      return "general";
    }
    // Truly unconfigured / new report:
    return "wizard";
  };

  const cleanPrefill = useMemo(() => decodeHtmlEntitiesDeep(prefill), [prefill]);

  const computedInitialFields = useMemo(() => {
    const decodedFields = decodeHtmlEntitiesDeep(initialFields);
    
    // If builder query param is present, preserve all saved fields and attach organisation template identifiers
    if (initialBuilder && !["INCOME_TAX", "IBBI_IVS", "BANK", "bank", "general", "wizard"].includes(initialBuilder)) {
      const decoded = decodeURIComponent(initialBuilder);
      const [qOrg, qSub] = decoded.includes("::") ? decoded.split("::") : [decoded, ""];

      return {
        ...(typeof decodedFields === "object" && decodedFields !== null ? decodedFields : {}),
        clientType: "organisation",
        organisationTemplate: qOrg,
        organisationSubTemplate: qSub || "",
        bankName: qOrg,
      };
    }

    if (decodedFields && typeof decodedFields === "object") return decodedFields;
    return {};
  }, [initialFields, initialBuilder]);

  const [activeFields, setActiveFields] = useState(computedInitialFields);
  const [activeBuilder, setActiveBuilder] = useState<BuilderType>(() => resolveBuilderType(computedInitialFields, initialBuilder));
  const [resetKey, setResetKey] = useState(0);
  const [resetError, setResetError] = useState<string | null>(null);

  // Only re-sync if the project itself changes (e.g. user navigated to another project page)
  const lastProjectIdRef = useRef(projectId);
  useEffect(() => {
    if (lastProjectIdRef.current !== projectId) {
      lastProjectIdRef.current = projectId;
      setActiveFields(computedInitialFields);
      setActiveBuilder(resolveBuilderType(computedInitialFields, builderQuery || searchParams.get("builder")));
    }
  }, [projectId, computedInitialFields, builderQuery, searchParams]);

  // Lock browser back & forward buttons
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", window.location.href);

      const handlePopState = () => {
        window.history.pushState(null, "", window.location.href);
      };

      window.addEventListener("popstate", handlePopState);
      return () => {
        window.removeEventListener("popstate", handlePopState);
      };
    }
  }, []);

  const handleWizardComplete = async (config: {
    clientType: 'individual' | 'organisation';
    organisationTemplate?: string;
    organisationSubTemplate?: string;
    institutionCategory?: string;
    bankName?: string;
    to?: string;
  }) => {
    // Start fresh — clear all previous draft fields on every template selection
    const updatedFields = { ...config };
    setActiveFields(updatedFields);
    setResetKey((prev) => prev + 1);

    let targetBuilder: BuilderType = 'general';
    if (config.organisationTemplate === 'INCOME_TAX') {
      targetBuilder = 'income_tax';
    } else if (config.organisationTemplate === 'IBBI_IVS') {
      targetBuilder = 'ibbi';
    } else if (config.clientType === 'organisation') {
      targetBuilder = 'bank';
    } else {
      targetBuilder = 'general';
    }

    setActiveBuilder(targetBuilder);

    // Update URL
    const org = config.organisationTemplate || '';
    const sub = config.organisationSubTemplate || '';
    const bankParam = sub ? `${org}::${sub}` : org;
    const url =
      targetBuilder === 'general'
        ? window.location.pathname
        : targetBuilder === 'bank'
        ? window.location.pathname + (bankParam ? `?builder=${encodeURIComponent(bankParam)}` : '')
        : window.location.pathname + '?builder=' + (targetBuilder === 'ibbi' ? 'IBBI_IVS' : 'INCOME_TAX');
    window.history.replaceState(null, '', url);

    try {
      await saveReportDraft(projectId, updatedFields);
    } catch (e) {
      console.error('Save draft on wizard complete failed:', e);
    }
  };


  const handleReset = async () => {
    // Reset report: Completely flush all previous data, photographs, and template variables
    const clearedFields = {};
    setActiveFields(clearedFields);
    setActiveBuilder("wizard");
    setResetKey((prev) => prev + 1);
    window.history.replaceState(null, "", window.location.pathname);

    try {
      setResetError(null);
      const res = await saveReportDraft(projectId, clearedFields);
      if (res && 'error' in res && res.error) {
        setResetError(`Failed to reset report: ${res.error}`);
      }
    } catch (err) {
      console.error("Reset save draft failed:", err);
      setResetError("Failed to reset report.");
    }
  };

  // Find bank specific builder if available with fallback and normalization
  const SelectedBankBuilder = useMemo(() => {
    if (activeBuilder !== "bank") return null;
    const org = (activeFields?.organisationTemplate || activeFields?.bankName || "").trim();
    const sub = (activeFields?.organisationSubTemplate || activeFields?.subTemplate || "").trim();
    const fullKey = sub ? `${org}::${sub}` : org;

    // 1. Direct exact match
    if (BANK_BUILDER_MAP[fullKey]) return BANK_BUILDER_MAP[fullKey];

    // 2. Case and whitespace normalized fullKey match
    const cleanFullKey = fullKey.toUpperCase().replace(/\s+/g, " ");
    const cleanOrg = org.toUpperCase().replace(/\s+/g, " ");

    const matchFullKey = Object.keys(BANK_BUILDER_MAP).find(
      (k) => k.toUpperCase().replace(/\s+/g, " ") === cleanFullKey
    );
    if (matchFullKey && BANK_BUILDER_MAP[matchFullKey]) {
      return BANK_BUILDER_MAP[matchFullKey];
    }

    // 3. Dedicated Kotak, SBI & IDBI sub-template routing
    const isKotak = cleanOrg.includes('KOTAK');
    if (isKotak) {
      const cleanSub = (sub || cleanOrg).toUpperCase().replace(/\s+/g, " ");
      const cat = ((activeFields?.kotakHllapCategory as string) || '').toUpperCase();

      if (cleanSub.includes('BUSINESS BANKING') || cleanSub.includes('BBG')) {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::BUSINESS BANKING GROUP'];
      }
      if (cleanSub.includes('IND') || cleanSub.includes('INDUSTRIAL') || cat === 'IND') {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP - Industrial Property'];
      }
      if (cleanSub.includes('LAND') || cleanSub.includes('L&B') || cat === 'L&B') {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP - Land & Building'];
      }
      if (cleanSub.includes('RESI') || cleanSub.includes('COMM') || cat === 'RES-COM') {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP - Residential cum Commercial'];
      }
      if (cleanSub.includes('VACANT') || cat === 'VL') {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP - Vacant Land'];
      }
      if (cleanSub.includes('FLAT') || cleanSub.includes('APARTMENT') || cat === 'FLAT') {
        return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP - Flat / Apartment'];
      }
      return BANK_BUILDER_MAP['KOTAK MAHINDRA BANK::HL-LAP'];
    }

    const isSbi = cleanOrg.includes('STATE BANK OF INDIA') || cleanOrg === 'SBI';
    if (isSbi) {
      const cleanSub = (sub || cleanOrg).toUpperCase().replace(/\s+/g, " ");
      if (cleanSub.includes('LAND') || cleanSub.includes('BUILDING')) {
        return BANK_BUILDER_MAP['STATE BANK OF INDIA-SBI::Land & Building'];
      }
      if (cleanSub.includes('FLAT') || cleanSub.includes('APARTMENT')) {
        return BANK_BUILDER_MAP['STATE BANK OF INDIA-SBI::Flat & Apartment'];
      }
    }

    const isIdbi = cleanOrg.includes('IDBI');
    if (isIdbi) {
      const cleanSub = (sub || cleanOrg).toUpperCase().replace(/\s+/g, " ");
      if (cleanSub.includes('BELOW') || cleanSub.includes('LAND')) {
        return BANK_BUILDER_MAP['IDBI BANK::BELOW 5CR'];
      }
      if (cleanSub.includes('ABOVE') || cleanSub.includes('FLAT') || cleanSub.includes('APARTMENT')) {
        return BANK_BUILDER_MAP['IDBI BANK::ABOVE 5CR'];
      }
      return BANK_BUILDER_MAP['IDBI BANK'];
    }

    // 4. Direct format match (e.g. if key is just 'Land & Building' or 'Flat & Apartment')
    if (sub && BANK_BUILDER_MAP[sub]) {
      return BANK_BUILDER_MAP[sub];
    }

    // 5. Fallback to org match if no sub-template match found
    if (BANK_BUILDER_MAP[org]) return BANK_BUILDER_MAP[org];

    const matchOrgKey = Object.keys(BANK_BUILDER_MAP).find(
      (k) => k.toUpperCase().replace(/\s+/g, " ") === cleanOrg
    );
    if (matchOrgKey && BANK_BUILDER_MAP[matchOrgKey]) {
      return BANK_BUILDER_MAP[matchOrgKey];
    }

    return BankReportBuilder;
  }, [activeBuilder, activeFields?.organisationTemplate, activeFields?.organisationSubTemplate, activeFields?.bankName, activeFields?.subTemplate]);

  if (activeBuilder === "wizard") {
    return (
      <>
        {resetError && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium flex items-center justify-between gap-2">
            <span>⚠️ {resetError}</span>
            <button type="button" onClick={() => setResetError(null)} className="font-bold cursor-pointer">✕</button>
          </div>
        )}
        <ReportSetupWizard
          key={`wizard-${resetKey}`}
          projectId={projectId}
          projectCode={projectCode}
          prefill={cleanPrefill}
          onComplete={handleWizardComplete}
        />
      </>
    );
  }

  if (activeBuilder === "income_tax") {
    return (
      <IncomeTaxReportBuilder
        key={`income_tax-${resetKey}`}
        projectId={projectId}
        projectCode={projectCode}
        initialFields={activeFields}
        status={status}
        userRole={userRole}
        bucketImages={bucketImages}
        prefill={cleanPrefill}
        onReset={handleReset}
      />
    );
  }

  if (activeBuilder === "ibbi") {
    return (
      <IBBIReportBuilder
        key={`ibbi-${resetKey}`}
        projectId={projectId}
        projectCode={projectCode}
        initialFields={activeFields}
        status={status}
        userRole={userRole}
        bucketImages={bucketImages}
        prefill={cleanPrefill}
        onReset={handleReset}
      />
    );
  }

  if (activeBuilder === "bank" && SelectedBankBuilder) {
    const BankComponent = SelectedBankBuilder;
    return (
      <BankComponent
        key={`bank-${activeFields?.organisationTemplate}-${activeFields?.organisationSubTemplate}-${resetKey}`}
        projectId={projectId}
        projectCode={projectCode}
        initialFields={activeFields}
        status={status}
        userRole={userRole}
        bucketImages={bucketImages}
        prefill={cleanPrefill}
        onResetWizard={handleReset}
      />
    );
  }

  return (
    <GeneralReportBuilder
      key={`general-${resetKey}`}
      projectId={projectId}
      projectCode={projectCode}
      initialFields={activeFields}
      status={status}
      userRole={userRole}
      bucketImages={bucketImages}
      prefill={cleanPrefill}
      onResetWizard={handleReset}
    />
  );
}

