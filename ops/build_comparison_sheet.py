"""Rebuild the static two-page PDF stationery with ReportLab 4.4.9.

Run this only when changing the design. Data is filled locally in channel-report.js.
"""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

DESTINATION = Path(__file__).resolve().parents[1] / "dashboard/static/studio/comparison-sheet.pdf"


def build():
    width, height = A4
    pdf = canvas.Canvas(str(DESTINATION), pagesize=A4, invariant=1, pageCompression=1)
    pdf.setTitle("Channel comparison")
    pdf.setAuthor("TrendPulse AI Pro")
    for number, title in enumerate(("Channel comparison", "Performance charts"), start=1):
        pdf.setFillColor(HexColor("#161932"))
        pdf.rect(0, height - 92, width, 92, stroke=0, fill=1)
        pdf.setFillColor(HexColor("#5740AC"))
        path = pdf.beginPath()
        path.moveTo(376, height - 92)
        path.lineTo(456, height)
        path.lineTo(width, height)
        path.lineTo(width, height - 92)
        path.close()
        pdf.drawPath(path, fill=1, stroke=0)
        pdf.setFillColor(HexColor("#7EF1D6"))
        for i, length in enumerate((6, 11, 8, 16)):
            pdf.roundRect(34 + i * 5, height - 31, 3.2, length, 1.5, fill=1, stroke=0)
        pdf.setFont("Helvetica-Bold", 10)
        pdf.drawString(61, height - 30, "TRENDPULSE   /   AI PRO")
        pdf.setFillColor(HexColor("#FFFFFF"))
        pdf.setFont("Helvetica-Bold", 26)
        pdf.drawString(33, height - 68, title)
        pdf.setFont("Helvetica-Bold", 9)
        pdf.drawRightString(width - 34, height - 37, "YOUTUBE   /   ANALYTICS")
        pdf.setStrokeColor(HexColor("#D5DBEB"))
        pdf.line(34, 42, width - 34, 42)
        pdf.setFillColor(HexColor("#56617C"))
        pdf.setFont("Helvetica", 9)
        pdf.drawString(34, 24, "TrendPulse AI Pro    /    Channel comparison")
        pdf.setFont("Helvetica-Bold", 9)
        pdf.drawRightString(width - 34, 24, f"0{number}    /    02")
        pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    build()
