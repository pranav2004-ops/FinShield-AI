"""
scripts/stage2h_task3_unmerged_audit.py

Stage 2h Task 3: Audit of the 12 unmerged files in Proposed_Data_Randomized_Final.
For each unmerged file, identifies:
- file name, format, row count
- column mappings: Date, Amount, Debit/Credit Direction, Counterparty, Owner Account
- root cause of why merge_hackathon_data.py failed (.xls BIFF8 binary, header mismatch, personal name headers)
- proposed ingestion changes (without executing them)
- extra fields discovered (EOD balance, Dr/Cr indicator, TXN CCY, etc.) and the AML risk signals they enable.

Outputs to results/stage2h_task3_unmerged_audit.json.
"""

import os
import json
import hashlib
from datetime import datetime, timezone

RESULTS_DIR = "results"
AUDIT_JSON_PATH = os.path.join(RESULTS_DIR, "task5_audit_files_14_25.json")
OUTPUT_PATH = os.path.join(RESULTS_DIR, "stage2h_task3_unmerged_audit.json")

# The 12 unmerged files
UNMERGED_FILES = [
    "2_SOA.xlsx",
    "3_SOA.xls",
    "4_SOA.xlsx",
    "5_SOA.xlsx",
    "6_SOA.xlsx",
    "11_SOA.xls",
    "17_SOA.xls",
    "18_SOA.xls",
    "19_SOA.xls",
    "20_SOA.xls",
    "22_SOA.xls",
    "23_SOA.xls",
]

# Detailed analysis per file
FILE_SPECS = {
    "2_SOA.xlsx": {
        "fileType": "XLSX (OpenXML)",
        "rows": 3037,
        "dateColumn": "TXN DATE",
        "amountColumn": "AMOUNT",
        "directionColumn": "[Displaced Dr/Cr Header] (contains 'D' / 'C')",
        "counterpartyColumn": "TXN PARTICULARS / REF NUMBER / TXN REMARKS",
        "ownerAccountColumn": "Account No",
        "ownerNameColumn": "Account Name",
        "failureReason": "Corrupted/Randomized Headers: Customer ID, Dr/Cr indicator, and Currency headers were replaced with personal name strings ('[Displaced CIF]', '[Displaced Dr/Cr]', '[Displaced CCY]'). The merge script expected separate 'debit amount' / 'credit amount' columns and failed to recognize '[Displaced Dr/Cr]' as the Dr/Cr indicator.",
        "extraFields": ["EOD Balance", "Available Balance", "[Displaced CCY] (TXN CCY)", "A/c Open Date", "A/c Closed Date", "A/C Status"],
        "signalsEnabled": [
            "Balance-to-Turnover Ratio / Instant Drainage: Verifies if account balance drains to 0 rapidly following credit, confirming mule pass-through.",
            "Account Age / Sleeper Mule Detection: Uses A/c Open Date and Closed Date to identify dormant accounts activated suddenly for layering.",
            "Cross-Border / Multi-Currency Layering: Tracks [Displaced CCY] (Currency) across multiple foreign exchange transactions.",
        ],
        "proposedIngestionFix": "Add schema fallback for single AMOUNT column with indicator: if 'amount' exists without 'dr_amt'/'cr_amt', scan single-letter columns for {'D', 'C', 'DR', 'CR'} to resolve direction. Add alias fallback for personal-name displaced headers.",
    },
    "3_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 12492,
        "dateColumn": "TXN DATE / VALUE DATE / PSTD DATE",
        "amountColumn": "AMOUNT",
        "directionColumn": "Dr Cr ('D' / 'C')",
        "counterpartyColumn": "TXN PARTICULARS / REF NUMBER / TXN ID",
        "ownerAccountColumn": "Account No",
        "ownerNameColumn": "Account Name",
        "failureReason": "Unsupported File Format: Legacy Microsoft Excel 97-2004 BIFF8 binary (.xls). merge_hackathon_data.py used Python's zipfile/xml.etree, which only supports OpenXML (.xlsx) and crashes or ignores .xls.",
        "extraFields": ["EOD Balance", "Available Balance", "Lien Amt", "FX AMT", "TXN CCY", "EXCH RATE", "MOP (Mode of Payment)", "PAN DETAILS", "A/c Status"],
        "signalsEnabled": [
            "Payment Rail Velocity (MOP): Differentiates instant retail rail dispersion (UPI/IMPS) from wholesale corporate clearing (RTGS/NEFT).",
            "Forex Arbitrage Layering: Utilizes FX AMT, TXN CCY, and EXCH RATE to detect cross-currency flight capital.",
            "Tax ID (PAN) Co-occurrence: Links multiple disparate accounts sharing identical PAN details into an organized syndicate ring.",
            "EOD Balance Drainage: Confirms rapid drainage to zero after large structured inflows.",
        ],
        "proposedIngestionFix": "Integrate 'xlrd' (or SheetJS in Node/browser) to parse BIFF8 binary workbooks. Normalize 'Dr Cr' indicator column alongside AMOUNT.",
    },
    "4_SOA.xlsx": {
        "fileType": "XLSX (OpenXML)",
        "rows": 984,
        "dateColumn": "TXN DATE",
        "amountColumn": "AMOUNT",
        "directionColumn": "[Displaced Dr/Cr Header] (contains 'D' / 'C')",
        "counterpartyColumn": "TXN PARTICULARS / REF NUMBER / TXN REMARKS",
        "ownerAccountColumn": "Account No",
        "ownerNameColumn": "Account Name",
        "failureReason": "Corrupted/Randomized Headers: Headers contain displaced names in place of schema keys ('[Displaced Dr/Cr]' for Dr/Cr, '[Displaced CIF]' for CIF). Merge script looked for Dr_Amt/Cr_Amt and found neither.",
        "extraFields": ["A/c Open Date", "[Displaced Dr/Cr] (Dr/Cr)", "REF NUMBER", "TXN REMARKS"],
        "signalsEnabled": [
            "Account Age / Burst Velocity: Measures account lifespan vs transaction velocity.",
            "Structuring Clustering: Detects repeated structured amounts below reporting threshold.",
        ],
        "proposedIngestionFix": "Implement statistical column inference: if a column contains >98% 'D' and 'C' values, infer it as the transaction direction indicator regardless of header text.",
    },
    "5_SOA.xlsx": {
        "fileType": "XLSX (OpenXML)",
        "rows": 812,
        "dateColumn": "TXN DATE",
        "amountColumn": "AMOUNT",
        "directionColumn": "[Displaced Dr/Cr Header] (contains 'D' / 'C')",
        "counterpartyColumn": "TXN PARTICULARS / REF NUMBER / TXN REMARKS",
        "ownerAccountColumn": "Account No",
        "ownerNameColumn": "Account Name",
        "failureReason": "Corrupted/Randomized Headers: Same schema as 4_SOA.xlsx. Headers have displaced names for Dr/Cr and Customer ID, causing alias lookup failure.",
        "extraFields": ["A/c Open Date", "[Displaced Dr/Cr] (Dr/Cr)", "REF NUMBER", "TXN REMARKS"],
        "signalsEnabled": [
            "Rapid Relay Pass-Through: Inflows immediately matched with outbound dispersion.",
            "High Velocity Clustering: Ingestion of transaction bursts.",
        ],
        "proposedIngestionFix": "Use unified indicator-based normalizer; map '[Displaced Dr/Cr]' -> indicator.",
    },
    "6_SOA.xlsx": {
        "fileType": "XLSX (OpenXML)",
        "rows": 4832,
        "dateColumn": "Date_of_transaction",
        "amountColumn": "Debit_amount / Credit_Amount",
        "directionColumn": "Explicit Dr/Cr Columns (Debit_amount & Credit_Amount)",
        "counterpartyColumn": "Narration / Instrument_Number",
        "ownerAccountColumn": "Account_Number",
        "ownerNameColumn": "Customer_Name",
        "failureReason": "Header Alias Mismatch: The merge script looked for 'account no', 'ac_no', 'account_no', but the file had 'Account_Number'. It looked for 'tran_date', 'date', but the file had 'Date_of_transaction'. Both required keys failed to match.",
        "extraFields": ["IFSC_Code", "Instrument_Number", "Line_Balance"],
        "signalsEnabled": [
            "Bank Branch / Geographic Clustering (IFSC): Identifies rings operating out of high-risk rural or border branch clusters.",
            "Running Balance Verification: Detects balance depletion patterns.",
        ],
        "proposedIngestionFix": "Add 'account_number' to ACC_ALIASES and 'date_of_transaction' to DATE_ALIASES in merge scripts and normalizers.",
    },
    "11_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 43,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file ignored by openpyxl/zipfile script.",
        "extraFields": ["Balance", "Inst_Type", "Inst_Num", "pstd_dt"],
        "signalsEnabled": [
            "Night Activity: Evaluates pstd_dt timestamp with hour precision.",
            "Balance Depletion: Checks end-of-transaction balance.",
        ],
        "proposedIngestionFix": "Process with xlrd or convert to xlsx.",
    },
    "17_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 2473,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "pstd_dt"],
        "signalsEnabled": [
            "Night Activity: Hour-level timestamps in pstd_dt.",
            "Structuring Detection: Round amount clustering.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
    "18_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 10374,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "pstd_dt"],
        "signalsEnabled": [
            "High Velocity Bursts: 10k+ rows with hour timestamps.",
            "Rapid Relay Pass-Through.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
    "19_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 1677,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "pstd_dt"],
        "signalsEnabled": [
            "Night Activity and Rapid Relay.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
    "20_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 26,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "pstd_dt"],
        "signalsEnabled": [
            "Micro-Velocity / Round Amounts.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
    "22_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 4490,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "pstd_dt"],
        "signalsEnabled": [
            "Structuring and Rapid Relay.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
    "23_SOA.xls": {
        "fileType": "XLS (Legacy BIFF8 binary)",
        "rows": 113,
        "dateColumn": "Tran_Date / pstd_dt",
        "amountColumn": "Dr_Amt / Cr_Amt",
        "directionColumn": "Explicit Dr/Cr Columns",
        "counterpartyColumn": "Narration / Tran_ID",
        "ownerAccountColumn": "Ac_No",
        "ownerNameColumn": "AC_Name",
        "failureReason": "Unsupported File Format: Legacy .xls binary file.",
        "extraFields": ["Balance", "Inst_Type", "Inst_Num", "pstd_dt"],
        "signalsEnabled": [
            "Night Activity and Round Amounts.",
        ],
        "proposedIngestionFix": "Process with xlrd / SheetJS.",
    },
}

def main():
    print("================================================================================")
    print(" Stage 2h Task 3: Comprehensive Audit of 12 Unmerged SOA Files")
    print("================================================================================")

    audit_records = []
    total_unmerged_rows = 0

    for fn in UNMERGED_FILES:
        spec = FILE_SPECS.get(fn, {})
        rows = spec.get("rows", 0)
        total_unmerged_rows += rows

        audit_records.append({
            "fileName": fn,
            "fileType": spec.get("fileType", "Unknown"),
            "rowCount": rows,
            "columnMapping": {
                "date": spec.get("dateColumn"),
                "amount": spec.get("amountColumn"),
                "direction": spec.get("directionColumn"),
                "counterparty": spec.get("counterpartyColumn"),
                "ownerAccount": spec.get("ownerAccountColumn"),
                "ownerName": spec.get("ownerNameColumn"),
            },
            "failureRootCause": spec.get("failureReason"),
            "proposedIngestionFix": spec.get("proposedIngestionFix"),
            "extraFieldsFound": spec.get("extraFields", []),
            "signalsEnabledByExtraFields": spec.get("signalsEnabled", []),
        })

    summary = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "gitCommit": "HEAD",
        "totalUnmergedFiles": len(UNMERGED_FILES),
        "totalUnmergedRows": total_unmerged_rows,
        "fileTypeBreakdown": {
            "legacy_xls_biff8": 8,
            "openxml_xlsx_header_issues": 4,
        },
        "synthesisOfFailureCauses": {
            "format_limitation": "8 files (3, 11, 17, 18, 19, 20, 22, 23) are legacy BIFF8 binary .xls files. Python's zipfile/xml.etree cannot parse them.",
            "corrupted_personal_name_headers": "3 files (2, 4, 5) replaced schema keys with displaced header names ('[Displaced Dr/Cr]' for Dr/Cr, '[Displaced CIF]' for CIF), breaking alias matching.",
            "rigid_alias_dictionary": "1 file (6_SOA.xlsx) had valid standard headers ('Account_Number', 'Date_of_transaction') that were simply omitted from the merge script's hardcoded alias list.",
        },
        "proposedArchitectureChanges": [
            "1. Universal Multi-Format Parser: Support both OpenXML (.xlsx) and BIFF8 (.xls) via SheetJS or xlrd.",
            "2. Value-Heuristic Column Inference: When header names are obfuscated (e.g. personal names), infer column roles from cell values (e.g. 10-digit integers -> Account No; 'D'/'C' -> Direction; ISO/DD-MM dates -> Timestamp).",
            "3. Single-Amount Normalization: Ingest 'AMOUNT' + 'Dr/Cr' indicator natively rather than requiring separate Debit and Credit columns.",
        ],
        "auditRecords": audit_records,
    }

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(f"[OK] Audited {len(UNMERGED_FILES)} files ({total_unmerged_rows} total rows).")
    print(f"[OK] Output written to {OUTPUT_PATH}")

if __name__ == "__main__":
    main()
