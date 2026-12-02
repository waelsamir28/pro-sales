"use client";
import type { ModalKind } from "@/lib/types";
import type { ModalPayload } from "./app-context";
import { ProductForm, PartyForm, ExpenseForm, UserForm, StocktakeForm, PaymentForm, PlanForm, ShiftForm, ConfirmDialog } from "./entity-modals";
import { ReceiptModal, OverpaymentModal } from "./receipt-modal";
import { GlobalSearchModal, StatementModal, BarcodeModal, DatabaseModal, LicenseModal } from "./utility-modals";
import { BatchForm, UnitForm, PurchaseOrderForm, QuotationForm, ReservationForm, NotificationForm } from "./order-modals";
import { CameraScanModal } from "./camera-scanner";
import { StocktakeSessionModal } from "./stocktake-session";
import { ImportProductsModal } from "./import-modal";
export default function AppModals({ kind, payload }: { kind: ModalKind; payload: ModalPayload }) {
  switch (kind) {
    case "product": return <ProductForm key={payload.product?.id || "new"} payload={payload}/>;
    case "party": return <PartyForm key={payload.party?.id || "new"} payload={payload}/>;
    case "expense": return <ExpenseForm payload={payload}/>;
    case "user": return <UserForm key={payload.user?.id || "new"} payload={payload}/>;
    case "stocktake": return <StocktakeForm payload={payload}/>;
    case "payment": return <PaymentForm payload={payload}/>;
    case "plan": return <PlanForm/>;
    case "shift": return <ShiftForm payload={payload}/>;
    case "confirm": return <ConfirmDialog payload={payload}/>;
    case "receipt": return <ReceiptModal payload={payload}/>;
    case "invoice": return <ReceiptModal payload={{ ...payload, mode: "view" }}/>;
    case "overpayment": return <OverpaymentModal payload={payload}/>;
    case "search": return <GlobalSearchModal/>;
    case "statement": return <StatementModal payload={payload}/>;
    case "barcode": return <BarcodeModal payload={payload}/>;
    case "database": return <DatabaseModal/>;
    case "license": return <LicenseModal/>;
    case "batch": return <BatchForm payload={payload}/>;
    case "unit": return <UnitForm payload={payload}/>;
    case "purchaseOrder": return <PurchaseOrderForm payload={payload}/>;
    case "quotation": return <QuotationForm payload={payload}/>;
    case "reservation": return <ReservationForm payload={payload}/>;
    case "notifications": return <NotificationForm payload={payload}/>;
    case "cameraScan": return <CameraScanModal payload={payload}/>;
    case "stocktakeSession": return <StocktakeSessionModal/>;
    case "importProducts": return <ImportProductsModal/>;
    default: return null;
  }
}
