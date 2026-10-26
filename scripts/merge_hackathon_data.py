"""
scripts/merge_hackathon_data.py

Utility script to parse and merge Bank Statements of Account (SOA) from
the Proposed_Data_Randomized_Final directory into a unified CSV dataset
compatible with FinShield-AI and forensic AML analysis.
"""

import os
import csv
import zipfile
import datetime
import xml.etree.ElementTree as ET

DATA_DIR = "Proposed_Data_Randomized_Final"
OUTPUT_CSV = os.path.join(DATA_DIR, "merged_hackathon_dataset.csv")

def parse_xlsx(file_path):
    ns = {'ns': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    try:
        with zipfile.ZipFile(file_path, 'r') as z:
            shared = []
            if 'xl/sharedStrings.xml' in z.namelist():
                tree = ET.fromstring(z.read('xl/sharedStrings.xml'))
                shared = [elem.text or '' for elem in tree.findall('.//ns:t', ns)]
                
            if 'xl/worksheets/sheet1.xml' not in z.namelist():
                return []
                
            root = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
            rows = root.findall('.//ns:row', ns)
            if not rows:
                return []
            
            parsed_rows = []
            for r in rows:
                row_dict = {}
                for c in r.findall('ns:c', ns):
                    col_letter = ''.join(ch for ch in c.attrib.get('r', '') if ch.isalpha())
                    t = c.attrib.get('t')
                    v = c.find('ns:v', ns)
                    is_t = c.find('ns:is/ns:t', ns)
                    val = ''
                    if is_t is not None:
                        val = is_t.text or ''
                    elif v is not None:
                        if t == 's' and v.text and v.text.isdigit() and int(v.text) < len(shared):
                            val = shared[int(v.text)] or ''
                        else:
                            val = v.text or ''
                    row_dict[col_letter] = val
                parsed_rows.append(row_dict)
                
            if not parsed_rows:
                return []
                
            h_row = parsed_rows[0]
            cols = sorted(h_row.keys(), key=lambda x: (len(x), x))
            headers = [str(h_row.get(col, '')).strip() for col in cols]
            
            result = []
            for r in parsed_rows[1:]:
                row_data = {headers[i]: r.get(col, '') for i, col in enumerate(cols) if i < len(headers)}
                result.append(row_data)
            return result
    except Exception as e:
        print(f"Error parsing {file_path}: {e}")
        return []

def excel_serial_to_date(serial_str):
    try:
        s = float(serial_str)
        if 20000 <= s <= 75000:
            d = datetime.date(1899, 12, 30) + datetime.timedelta(days=int(s))
            return d.strftime("%Y-%m-%d")
    except Exception:
        pass
    return serial_str

def find_val(row_dict, aliases):
    for k, v in row_dict.items():
        clean_k = k.strip().lower()
        if clean_k in aliases and v:
            return str(v).strip()
    return ""

def main():
    if not os.path.exists(DATA_DIR):
        print(f"Directory {DATA_DIR} not found.")
        return

    files = [f for f in os.listdir(DATA_DIR) if f.endswith('.xlsx') and not f.startswith('~$') and not f.startswith('merged_')]
    files.sort()
    print(f"Found {len(files)} XLSX files to process.")

    all_txns = []
    
    # Aliases
    ACC_ALIASES = ["account no", "ac_no", "account_no", "account", "cust_id", "customer id"]
    NAME_ALIASES = ["customer name", "ac_name", "account name", "name"]
    DATE_ALIASES = ["transaction date", "tran_date", "date", "pstd_dt", "value_dt"]
    NARR_ALIASES = ["narration", "remarks", "rmks", "description", "txn particulars", "inst_num"]
    DR_ALIASES = ["debit amount", "dr_amt", "debit", "dr"]
    CR_ALIASES = ["credit amount", "cr_amt", "credit", "cr"]
    TXN_ID_ALIASES = ["tran_id", "transaction id", "transaction_id", "ref number"]

    for filename in files:
        filepath = os.path.join(DATA_DIR, filename)
        rows = parse_xlsx(filepath)
        file_txns = 0

        for r in rows:
            acc = find_val(r, ACC_ALIASES)
            name = find_val(r, NAME_ALIASES)
            raw_date = find_val(r, DATE_ALIASES)
            date = excel_serial_to_date(raw_date)
            narr = find_val(r, NARR_ALIASES)
            txn_id = find_val(r, TXN_ID_ALIASES)
            dr_str = find_val(r, DR_ALIASES)
            cr_str = find_val(r, CR_ALIASES)

            dr_amt = 0.0
            cr_amt = 0.0
            try:
                if dr_str: dr_amt = float(dr_str.replace(',', ''))
            except: pass
            try:
                if cr_str: cr_amt = float(cr_str.replace(',', ''))
            except: pass

            counterparty = narr if narr else (txn_id if txn_id else "UNKNOWN_COUNTERPARTY")

            if dr_amt > 0:
                all_txns.append({
                    "From_Account": f"ACC-{acc}" if acc else "ACC-UNKNOWN",
                    "To_Account": counterparty,
                    "Amount": dr_amt,
                    "Timestamp": date,
                    "Account_Name": name,
                    "Transaction_Type": "DEBIT",
                    "Transaction_ID": txn_id if txn_id else f"TXN-{filename}-{file_txns+1}",
                    "Narration": narr,
                    "Source_File": filename
                })
                file_txns += 1

            if cr_amt > 0:
                all_txns.append({
                    "From_Account": counterparty,
                    "To_Account": f"ACC-{acc}" if acc else "ACC-UNKNOWN",
                    "Amount": cr_amt,
                    "Timestamp": date,
                    "Account_Name": name,
                    "Transaction_Type": "CREDIT",
                    "Transaction_ID": txn_id if txn_id else f"TXN-{filename}-{file_txns+1}",
                    "Narration": narr,
                    "Source_File": filename
                })
                file_txns += 1

        print(f"  Processed {filename}: {len(rows)} statement rows -> {file_txns} normalized transactions.")

    if not all_txns:
        print("No transactions generated.")
        return

    # Write CSV
    fields = ["From_Account", "To_Account", "Amount", "Timestamp", "Account_Name", "Transaction_Type", "Transaction_ID", "Narration", "Source_File"]
    with open(OUTPUT_CSV, mode="w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(all_txns)

    print(f"\nSuccessfully generated {OUTPUT_CSV}!")
    print(f"Total Transactions: {len(all_txns)}")
    unique_accs = set(t["From_Account"] for t in all_txns) | set(t["To_Account"] for t in all_txns)
    print(f"Total Unique Entities / Accounts: {len(unique_accs)}")

if __name__ == "__main__":
    main()

