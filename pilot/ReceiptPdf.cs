using System.Globalization;
using System.Text;
namespace Badri.Pilot;

/// <summary>A real downloadable, one-page collection acknowledgement from a persisted
/// payment record. Not a tax invoice, bank settlement slip or invented/sample data.</summary>
public static class ReceiptPdf
{
    static string Safe(string? value)
    {
        if(string.IsNullOrEmpty(value))return "-";
        // Built-in PDF Helvetica is ASCII/Latin only. This factual PDF uses a simple
        // English receipt layout; Tamil rendering in the browser retains Noto Sans Tamil.
        var text=new string(value.Select(c=>c is >= ' ' and <= '~'?c:'?').ToArray());
        if(text.Length>85)text=text[..85];
        return text.Replace("\\","\\\\").Replace("(","\\(").Replace(")","\\)");
    }
    public static byte[] Create(IReadOnlyDictionary<string,string> r)
    {
        var g=(string key)=>r.TryGetValue(key,out var v)?v:"";
        var amount=decimal.TryParse(g("amount"),NumberStyles.Number,CultureInfo.InvariantCulture,out var a)?a:0m;
        var posted=g("status")=="Cleared";
        var lines=new[]
        {
          "BADRI TRADEFLOW",
          "COLLECTION ACKNOWLEDGEMENT - NOT A GST INVOICE",
          "--------------------------------------------------------------",
          "Receipt reference: "+Safe(g("id")),
          "Business / retailer: "+Safe(g("retailer")),
          "Related bill number: "+Safe(g("billNo")),
          "Recorded by: "+Safe(g("by")),
          "Recorded at (UTC): "+Safe(g("at")),
          "Payment method: "+Safe(g("mode")),
          "Amount recorded: INR "+amount.ToString("N2",CultureInfo.GetCultureInfo("en-IN")),
          "Current application status: "+Safe(g("status")),
          "--------------------------------------------------------------",
          posted?"STATUS: CLEARED IN APP FOLLOWING OWNER EVIDENCE REVIEW":
             "PENDING: NOT CLEARED; NOT EVIDENCE OF BANK SETTLEMENT",
          "This document records an existing application collection event.",
          "Verify against original paper, bank and owner handover as required.",
          "Generated at UTC: "+DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture)
        };
        var y=790;
        var drawing=new StringBuilder("BT /F1 14 Tf 50 0 Td ");
        foreach(var line in lines)
        {
            drawing.Append("1 0 0 1 0 ").Append((790-y)==0?"0": "-26")
               .Append(" Tm (").Append(Safe(line)).Append(") Tj\n");
            y-=26;
        }
        drawing.Append("ET");
        var content=Encoding.ASCII.GetBytes(drawing.ToString());
        var ms=new MemoryStream();
        void Put(string s){var b=Encoding.ASCII.GetBytes(s);ms.Write(b,0,b.Length);}
        Put("%PDF-1.4\n");
        var offsets=new List<long>{0};
        void Obj(int n,string body){offsets.Add(ms.Position);Put(n+" 0 obj\n"+body+"\nendobj\n");}
        Obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
        Obj(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        Obj(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
        Obj(4,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
        offsets.Add(ms.Position);
        Put("5 0 obj\n<< /Length "+content.Length+" >>\nstream\n");
        ms.Write(content,0,content.Length);
        Put("\nendstream\nendobj\n");
        var start=ms.Position;
        Put("xref\n0 6\n0000000000 65535 f \n");
        foreach(var offset in offsets.Skip(1))
            Put(offset.ToString("D10",CultureInfo.InvariantCulture)+" 00000 n \n");
        Put("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF");
        return ms.ToArray();
    }
}