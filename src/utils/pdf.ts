import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ActivityLog, AuditRecord, Credit, CreditPayment, Sale } from '../types';
import { formatBs, formatMoney, formatNowDateTime } from './format';

const BRAND_PINK: [number, number, number] = [217, 56, 140];
const BRAND_SUN: [number, number, number] = [250, 204, 21];
const INK_DARK: [number, number, number] = [24, 19, 26];
const INK_MUTED: [number, number, number] = [94, 82, 96];

function getFinalY(doc: jsPDF, fallback: number): number {
  const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return withTable.lastAutoTable?.finalY ?? fallback;
}

function drawBrandHeader(doc: jsPDF, rightTitle: string, rightLines: string[], width = 210) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...BRAND_PINK);
  doc.text('ORINOCO', 14, 18);

  doc.setFillColor(...BRAND_SUN);
  doc.circle(49, 15, 3, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_MUTED);
  doc.text('Accesorios · Moda Femenina e Infantil', 14, 23.5);

  const rightX = width - 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...BRAND_PINK);
  doc.text(rightTitle, rightX, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...INK_MUTED);
  rightLines.forEach((line, idx) => {
    doc.text(line, rightX, 21.5 + idx * 4.5, { align: 'right' });
  });

  doc.setDrawColor(241, 228, 236);
  doc.setLineWidth(0.4);
  doc.line(14, 30, rightX, 30);
}

export function generateSalePDF(sale: Sale, currentRate: number): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const rate = sale.rateAtSale > 0 ? sale.rateAtSale : currentRate;
  const title = sale.voided
    ? 'COMPROBANTE ANULADO'
    : sale.saleMode === 'abono'
      ? 'COMPROBANTE DE ABONO'
      : 'NOTA DE ENTREGA / RECIBO';

  drawBrandHeader(doc, title, [
    `N°: ${sale.receiptNumber} · ${sale.date}`,
    `Tasa aplicada: Bs. ${Number(rate).toFixed(2)} / $`,
  ]);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_DARK);
  doc.text(`Clienta: ${sale.customerName || 'Cliente General'}`, 14, 38);
  doc.text(
    `Cédula/RIF: ${sale.customerId || '—'}   ·   Teléfono: ${sale.customerPhone || '—'}`,
    14,
    43.5,
  );
  const modeText =
    sale.saleMode === 'credit'
      ? 'Crédito en cuotas'
      : sale.saleMode === 'abono'
        ? 'Abono a crédito'
        : 'Contado';
  doc.text(
    `Modalidad: ${modeText}   ·   Método: ${sale.paymentMethod}   ·   Moneda base: ${sale.currency}`,
    14,
    49,
  );

  if (sale.voided) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(190, 18, 60);
    doc.text(
      `ANULADA el ${sale.voidedAt || '—'}${sale.voidReason ? ` · Motivo: ${sale.voidReason}` : ''}`,
      14,
      55,
    );
  }

  let y = sale.voided ? 62 : 56;
  if (Array.isArray(sale.items) && sale.items.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['SKU', 'Prenda', 'Talla / Color', 'Cant.', 'Precio ($)', 'Total ($)']],
      body: sale.items.map((item) => [
        item.sku,
        item.name,
        `${item.size} / ${item.color}`,
        String(item.qty),
        formatMoney(item.price),
        formatMoney(item.price * item.qty),
      ]),
      headStyles: { fillColor: BRAND_PINK, textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      columnStyles: { 3: { halign: 'center' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    y = getFinalY(doc, y) + 9;
  }

  doc.setFontSize(9.5);
  doc.setTextColor(...INK_MUTED);
  doc.setFont('helvetica', 'normal');
  doc.text(`Subtotal: ${formatMoney(sale.subtotal)}`, 196, y, { align: 'right' });
  y += 5.5;
  if (sale.discount > 0) {
    doc.text(`Descuento: -${formatMoney(sale.discount)}`, 196, y, { align: 'right' });
    y += 5.5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK_DARK);
  doc.text(`Total Operación: ${formatMoney(sale.total)} (${formatBs(sale.total, rate)})`, 196, y, {
    align: 'right',
  });
  y += 6;

  doc.setTextColor(...BRAND_PINK);
  doc.text(
    `Cobrado en Caja: ${formatMoney(sale.amountPaidNow)} (${formatBs(sale.amountPaidNow, rate)})`,
    196,
    y,
    { align: 'right' },
  );

  if (sale.pendingBalance > 0.01 && !sale.voided) {
    y += 6;
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Saldo Pendiente: ${formatMoney(sale.pendingBalance)} (${formatBs(sale.pendingBalance, rate)})`,
      196,
      y,
      { align: 'right' },
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...INK_MUTED);
  doc.text('Gracias por su compra en Orinoco Accesorios.', 105, 282, { align: 'center' });
  doc.save(`OrinocoAccesorios_${sale.receiptNumber}.pdf`);
}

export function generateCreditStatementPDF(credit: Credit, rate: number): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawBrandHeader(doc, 'ESTADO DE CUENTA', [
    `Recibo: ${credit.receiptNumber}`,
    `Emitido: ${formatNowDateTime()}`,
  ]);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_DARK);
  doc.text(`Clienta: ${credit.customerName}   ·   Teléfono: ${credit.customerPhone || '—'}`, 14, 38);
  doc.text(
    `Compra: ${formatMoney(credit.totalAmount)}   ·   Pagado: ${formatMoney(credit.amountPaid)}   ·   Saldo: ${formatMoney(credit.balance)} (${formatBs(credit.balance, rate)})`,
    14,
    44,
  );

  autoTable(doc, {
    startY: 50,
    head: [['Cuota', 'Vencimiento', 'Monto ($)', 'Abonado ($)', 'Equiv. Bs.', 'Estado']],
    body: (credit.schedule || []).map((inst) => [
      `#${inst.number}`,
      inst.dueDate,
      formatMoney(inst.amount),
      formatMoney(inst.paidAmount || 0),
      formatBs(Math.max(0, inst.amount - (inst.paidAmount || 0)), rate),
      inst.paid ? 'Pagada' : 'Pendiente',
    ]),
    headStyles: { fillColor: BRAND_PINK, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 },
  });

  if (credit.payments && credit.payments.length > 0) {
    const payStartY = getFinalY(doc, 90) + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...INK_DARK);
    doc.text('Historial de Pagos y Abonos', 14, payStartY);

    autoTable(doc, {
      startY: payStartY + 3,
      head: [['Fecha', 'Monto ($)', 'Monto (Bs.)', 'Método', 'Nota / Ref.']],
      body: credit.payments.map((p) => [
        p.date,
        formatMoney(p.amount),
        formatBs(p.amount, p.rateAtPayment || rate),
        p.method,
        p.note || '—',
      ]),
      headStyles: { fillColor: [94, 82, 96], textColor: [255, 255, 255], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 2.2 },
      margin: { left: 14, right: 14 },
    });
  }

  doc.save(`OrinocoAccesorios_EstadoCuenta_${credit.receiptNumber}.pdf`);
}

export function generatePaymentReceiptPDF(
  credit: Credit,
  payment: CreditPayment,
  currentRate: number,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const rate = payment.rateAtPayment > 0 ? payment.rateAtPayment : currentRate;
  drawBrandHeader(doc, 'RECIBO DE ABONO', [
    `Crédito: ${credit.receiptNumber}`,
    `Fecha: ${payment.date}`,
  ]);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...INK_DARK);
  doc.text(`Clienta: ${credit.customerName} (${credit.customerPhone || '—'})`, 14, 40);
  doc.text(`Monto Abonado: ${formatMoney(payment.amount)} (${formatBs(payment.amount, rate)})`, 14, 48);
  doc.text(`Método de Pago: ${payment.method}`, 14, 55);
  doc.text(`Tasa aplicada: Bs. ${rate.toFixed(2)} / $`, 14, 62);
  doc.text(`Referencia / Nota: ${payment.note || '—'}`, 14, 69);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PINK);
  doc.text(
    `Saldo Restante: ${formatMoney(credit.balance)} (${formatBs(credit.balance, currentRate)})`,
    14,
    80,
  );
  doc.save(`OrinocoAccesorios_Abono_${credit.receiptNumber}.pdf`);
}

export function generateAuditPDF(audit: AuditRecord): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawBrandHeader(doc, `ACTA DE AUDITORÍA ${audit.code}`, [
    `Fecha: ${audit.date}`,
    `Ajustes: ${audit.adjustments.length} prenda(s)`,
  ]);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_DARK);
  doc.text(`Nota / Responsable: ${audit.note || '—'}`, 14, 38);
  doc.text(
    `Diferencia neta: ${audit.netUnits > 0 ? '+' : ''}${audit.netUnits} unds. · Impacto costo: ${formatMoney(audit.netMoney)}`,
    14,
    44,
  );

  autoTable(doc, {
    startY: 50,
    head: [['SKU', 'Prenda', 'Sistema', 'Físico', 'Diferencia', 'Impacto ($)']],
    body: audit.adjustments.map((item) => [
      item.sku,
      item.name,
      String(item.systemStock),
      String(item.physicalStock),
      item.diff > 0 ? `+${item.diff}` : String(item.diff),
      formatMoney(item.impact),
    ]),
    headStyles: { fillColor: BRAND_PINK, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.4 },
    margin: { left: 14, right: 14 },
  });

  doc.save(`OrinocoAccesorios_${audit.code}.pdf`);
}

export function generateActivityLogPDF(logs: ActivityLog[], operatorName: string): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawBrandHeader(
    doc,
    'BITÁCORA DE AUDITORÍA',
    [`Generado: ${formatNowDateTime()}`, `Por: ${operatorName} · ${logs.length} registros`],
    297,
  );

  autoTable(doc, {
    startY: 36,
    head: [['Fecha y Hora', 'Usuario', 'Módulo', 'Acción', 'Detalle']],
    body: logs.map((l) => [l.date, `${l.username} (${l.userName})`, l.module, l.action, l.detail]),
    headStyles: { fillColor: BRAND_PINK, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  doc.save(`OrinocoAccesorios_Bitacora_${new Date().toISOString().slice(0, 10)}.pdf`);
}
