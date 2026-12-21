import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Archive,
  RotateCcw,
  Pencil,
  Download,
  Upload,
  Trash2,
  Tags,
  Barcode,
  ArrowUpDown,
  Eye,
} from "lucide-react";
import PageHeader from "@/components/shared/PageHeader";
import DataTable from "@/components/shared/DataTable";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatCurrency, formatDate, generateBarcode } from "@/lib/utils";
import { api } from "@/lib/api";
import { downloadCSV, downloadPDF } from "@/lib/export";
import { useModuleShortcuts } from "@/hooks/useModuleShortcuts";
import { useDebounce } from "@/hooks/useDebounce";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import PasswordConfirmDialog from "@/components/shared/PasswordConfirmDialog";
import ExportButton from "@/components/shared/ExportButton";
import PrintBarcodeDialog from "@/components/shared/PrintBarcodeDialog";
import { ShortcutHint } from "@/components/shared/Kbd";
import type { Product, ProductPriceInput, Category, Company } from "@/types";

interface CsvRow {
  rowNum: number;
  barcode: string;
  name: string;
  category: string;
  location: string;
  company: string;
  purchasePrice: string;
  salePrice: string;
  expiry: string;
  error?: string;
}

interface ImportRowResult {
  rowNum: number;
  barcode: string;
  name: string;
  status: "pending" | "completed" | "rejected";
  message?: string;
}

const HEADER_LOOKUP: Record<string, string> = {
  barcode: "barcode",
  "bar code": "barcode",
  code: "barcode",
  "baar code": "barcode",
  baarcode: "barcode",
  "product code": "barcode",
  "item code": "barcode",
  sku: "barcode",
  upc: "barcode",
  ean: "barcode",
  name: "name",
  "product name": "name",
  medicine: "name",
  "medicine name": "name",
  item: "name",
  "item name": "name",
  product: "name",
  description: "name",
  "drug name": "name",
  medication: "name",
  "purchased price": "purchasePrice",
  purchasedprice: "purchasePrice",
  "purchase price": "purchasePrice",
  purchaseprice: "purchasePrice",
  price: "purchasePrice",
  purchase: "purchasePrice",
  "cost price": "purchasePrice",
  cost: "purchasePrice",
  "buying price": "purchasePrice",
  "buy price": "purchasePrice",
  "sale price": "salePrice",
  saleprice: "salePrice",
  "selling price": "salePrice",
  "retail price": "salePrice",
  retail: "salePrice",
  "sales price": "salePrice",
  "sell price": "salePrice",
  "unit price": "salePrice",
  mrp: "salePrice",
  "price retail": "salePrice",
  category: "category",
  categories: "category",
  cat: "category",
  section: "category",
  type: "category",
  class: "category",
  location: "location",
  loc: "location",
  shelf: "location",
  rack: "location",
  position: "location",
  storage: "location",
  "expiry date": "expiry",
  "expiry time": "expiry",
  expiry: "expiry",
  exp: "expiry",
  expiration: "expiry",
  "exp date": "expiry",
  "use by": "expiry",
  company: "company",
  manufacturer: "company",
  brand: "company",
  "company name": "company",
  vendor: "company",
  supplier: "company",
};

interface PriceTierForm {
  id?: string;
  purchasePrice: string;
  salePrice: string;
}

interface ProductForm {
  barcode: string;
  name: string;
  category: string;
  location: string;
  company: string;
  purchasePrice: string;
  salePrice: string;
  prices: PriceTierForm[];
}

const emptyPriceTier = (): PriceTierForm => ({
  purchasePrice: "",
  salePrice: "",
});

const emptyForm = (): ProductForm => ({
  barcode: generateBarcode(),
  name: "",
  category: "",
  location: "",
  company: "",
  purchasePrice: "",
  salePrice: "",
  prices: [],
});

export default function Products() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [lastAddedProduct, setLastAddedProduct] = useState<{
    barcode: string;
    name: string;
    price: number;
  } | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm());
  const [barcodeExists, setBarcodeExists] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<CsvRow[]>([]);
  const [importImporting, setImportImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [importResults, setImportResults] = useState<ImportRowResult[]>([]);
  const [importResultsOpen, setImportResultsOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [catEditingId, setCatEditingId] = useState<string | null>(null);
  const [catDeleteId, setCatDeleteId] = useState<string | null>(null);
  const [catName, setCatName] = useState("");
  const [catSearch, setCatSearch] = useState("");
  const [printBarcode, setPrintBarcode] = useState<any | null>(null);
  const [archivePasswordOpen, setArchivePasswordOpen] = useState(false);
  const [archiveTargetId, setArchiveTargetId] = useState<string | null>(null);
  const [restorePasswordOpen, setRestorePasswordOpen] = useState(false);
  const [restoreTargetId, setRestoreTargetId] = useState<string | null>(null);
  const [hardDeletePasswordOpen, setHardDeletePasswordOpen] = useState(false);
  const [hardDeleteTargetId, setHardDeleteTargetId] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [sortBy, setSortBy] = useState<string>("updatedAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const debouncedSearch = useDebounce(search, 300);

  const handleSort = (key: string) => {
    if (sortBy === key) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortOrder(key === "name" ? "asc" : "desc");
    }
    setPage(1);
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, showArchived, limit, sortBy, sortOrder]);

  const { data: paginatedData, isLoading } = useQuery({
    queryKey: ["products", showArchived, page, limit, debouncedSearch, sortBy, sortOrder],
    queryFn: () => api.products.listPaginated({
      page,
      limit,
      search: debouncedSearch,
      archivedOnly: showArchived,
      sortBy,
      sortOrder,
    }),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const rawProducts = paginatedData?.data || [];
  const products = rawProducts.filter((p: Product) =>
    showArchived ? !p.active : !!p.active
  );
  const meta = paginatedData?.meta || { total: 0, page: 1, limit: 50, totalPages: 1 };
  const invalidBaseSalePrice =
    form.salePrice.trim() !== "" &&
    Number(form.salePrice) !== 0 &&
    Number.isFinite(Number(form.purchasePrice)) &&
    Number.isFinite(Number(form.salePrice)) &&
    Number(form.salePrice) <= Number(form.purchasePrice);
  const invalidTierSalePrices = form.prices.map((tier) => {
    const purchasePrice = Number(tier.purchasePrice);
    const salePrice = Number(tier.salePrice);
    return (
      tier.purchasePrice.trim() !== "" &&
      tier.salePrice.trim() !== "" &&
      salePrice !== 0 &&
      Number.isFinite(purchasePrice) &&
      Number.isFinite(salePrice) &&
      salePrice <= purchasePrice
    );
  });
  const hasInvalidSalePrice = invalidBaseSalePrice || invalidTierSalePrices.some(Boolean);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => api.categories.list(),
  });

  const { data: companies } = useQuery({
    queryKey: ["companies", "options"],
    queryFn: () => api.companies.list(),
  });

  const companyOptions = useMemo(() => {
    const options = (companies ?? []).map((company: Company) => ({
      value: company.name,
      label: company.name,
    }));

    // A product saved before companies became a fixed list can still carry a name
    // that no longer exists. Keep it selectable so editing does not silently clear it.
    if (form.company && !options.some((option) => option.value === form.company)) {
      options.unshift({ value: form.company, label: `${form.company} (not in list)` });
    }

    return [{ value: "", label: "No company" }, ...options];
  }, [companies, form.company]);

  const categoryOptions = useMemo(() => {
    const options = (categories ?? []).map((cat: Category) => ({
      value: cat.name,
      label: cat.name,
    }));

    if (form.category && !options.some((option) => option.value === form.category)) {
      options.unshift({ value: form.category, label: `${form.category} (not in list)` });
    }

    return [{ value: "", label: "No category" }, ...options];
  }, [categories, form.category]);

  const knownCompanyNames = useMemo(
    () => new Set((companies ?? []).map((company: Company) => company.name.toLowerCase())),
    [companies]
  );

  useEffect(() => {
    if (open && barcodeInputRef.current) {
      setTimeout(() => barcodeInputRef.current?.focus(), 100);
    }
  }, [open]);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  async function checkBarcode(barcode: string) {
    if (!barcode.trim()) {
      setBarcodeExists(null);
      return;
    }
    try {
      const existing = await api.products.getByBarcode(barcode.trim());
      if (existing && existing.id !== editingId) {
        setBarcodeExists(`Barcode already in use by "${existing.name}"`);
      } else {
        setBarcodeExists(null);
      }
    } catch {
      setBarcodeExists(null);
    }
  }

  // Frontend filtering replaced by backend search

  function buildPricesPayload(): ProductPriceInput[] {
    const validPrices = form.prices.filter((p) => p.purchasePrice);
    return validPrices.map((p) => ({
      ...(p.id ? { id: p.id } : {}),
      purchasePrice: Number(p.purchasePrice),
      salePrice: Number(p.salePrice) || 0,
    }));
  }

  const createMutation = useMutation({
    mutationFn: () =>
      api.products.create({
        barcode: form.barcode,
        name: form.name,
        category: form.category,
        location: form.location,
        company: form.company,
        purchasePrice: Number(form.purchasePrice),
        salePrice: Number(form.salePrice) || 0,
        prices: buildPricesPayload(),
      }),
    onSuccess: (product) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setAddedId(product.id);
      setLastAddedProduct({
        barcode: product.barcode,
        name: product.name,
        price: product.sale_price,
      });
      setOpen(false);
      toast.success("Product created");
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      api.products.update(editingId!, {
        barcode: form.barcode,
        name: form.name,
        category: form.category,
        location: form.location,
        company: form.company,
        purchasePrice: Number(form.purchasePrice),
        salePrice: Number(form.salePrice) || 0,
        prices: buildPricesPayload(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["recent-stock-purchases"] });
      // Snap the list back to "last updated first" so the just-edited product appears on top
      setSortBy("updatedAt");
      setSortOrder("desc");
      setPage(1);
      setOpen(false);
      setEditingId(null);
      toast.success("Product updated");
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.products.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product archived");
      setArchivePasswordOpen(false);
      setArchiveTargetId(null);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => api.products.restore(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product restored");
      setRestorePasswordOpen(false);
      setRestoreTargetId(null);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const hardDeleteMutation = useMutation({
    mutationFn: (id: string) => api.products.hardDelete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["barcodes"] });
      toast.success("Product permanently deleted");
      setHardDeletePasswordOpen(false);
      setHardDeleteTargetId(null);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const catCreateMutation = useMutation({
    mutationFn: () => api.categories.create({ name: catName }),
    onSuccess: () => {
      toast.success("Category created");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      setCatName("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const catUpdateMutation = useMutation({
    mutationFn: () => api.categories.update(catEditingId!, { name: catName }),
    onSuccess: () => {
      toast.success("Category updated");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      setCatOpen(false);
      setCatEditingId(null);
      setCatName("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const catDeleteMutation = useMutation({
    mutationFn: (id: string) => api.categories.delete(id),
    onSuccess: () => {
      toast.success("Category deleted");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      setCatDeleteId(null);
    },
    onError: (err: Error) => {
      toast.error(err.message);
      setCatDeleteId(null);
    },
  });

  function openAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setBarcodeExists(null);
    setOpen(true);
  }

  function openEdit(product: Product) {
    setEditingId(product.id);
    const p = product.prices;
    setForm({
      barcode: product.barcode,
      name: product.name,
      category: product.category,
      location: product.location,
      company: product.company || "",
      purchasePrice: String(product.purchase_price),
      salePrice: String(product.sale_price),
      prices: p
        // Server returns tiers oldest-first; show newest-first so added tiers appear on top
        ? [...p].reverse().map((pt) => ({
          id: pt.id,
          purchasePrice: String(pt.purchasePrice),
          salePrice: String(pt.salePrice),
          }))
        : [],
    });
    setBarcodeExists(null);
    setOpen(true);
  }

  function addPriceTier() {
    // Prepend so the new tier's fields are the first pair in the list
    setForm((prev) => ({ ...prev, prices: [emptyPriceTier(), ...prev.prices] }));
  }

  function removePriceTier(index: number) {
    setForm((prev) => ({ ...prev, prices: prev.prices.filter((_, i) => i !== index) }));
  }

  function updatePriceTier(index: number, field: keyof PriceTierForm, value: string) {
    setForm((prev) => ({
      ...prev,
      prices: prev.prices.map((pt, i) => (i === index ? { ...pt, [field]: value } : pt)),
    }));
  }

  function normalizeHeader(h: string) {
    return h
      .trim()
      .replace(/^\uFEFF/, "")
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function matchHeader(header: string): string | null {
    return HEADER_LOOKUP[normalizeHeader(header)] || null;
  }

  function parseCsvContent(text: string): { errors: string[]; rows: CsvRow[] } {
    const lines = text.split("\n").filter((l) => l.trim());
    if (lines.length < 2)
      return { errors: ["CSV must have a header row and at least one data row"], rows: [] };

    const rawHeaders = parseCsvLine(lines[0]);
    const headerMap = new Map<number, string>();
    const unmatchedHeaders: string[] = [];

    for (let i = 0; i < rawHeaders.length; i++) {
      const matched = matchHeader(rawHeaders[i]);
      if (matched) {
        headerMap.set(i, matched);
      } else {
        unmatchedHeaders.push(normalizeHeader(rawHeaders[i]));
      }
    }

    if (!hasHeader(headerMap, "barcode"))
      return { errors: ["Missing required column: barcode (or bar code, code)"], rows: [] };
    if (!hasHeader(headerMap, "name"))
      return {
        errors: ["Missing required column: name (or product name, medicine, item)"],
        rows: [],
      };
    if (!hasHeader(headerMap, "purchasePrice"))
      return { errors: ["Missing required column: purchase price (or price, purchase)"], rows: [] };

    const errors: string[] = [];
    if (unmatchedHeaders.length > 0) {
      errors.push(`Unrecognized columns ignored: ${unmatchedHeaders.join(", ")}`);
    }

    const rows: CsvRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const row: CsvRow = {
        rowNum: i + 1,
        barcode: cols[findIndex(headerMap, "barcode")]?.trim() || "",
        name: cols[findIndex(headerMap, "name")]?.trim() || "",
        purchasePrice: cols[findIndex(headerMap, "purchasePrice")]?.trim() || "",
        salePrice: hasHeader(headerMap, "salePrice")
          ? cols[findIndex(headerMap, "salePrice")]?.trim() || ""
          : "",
        category: hasHeader(headerMap, "category")
          ? cols[findIndex(headerMap, "category")]?.trim() || ""
          : "",
        location: hasHeader(headerMap, "location")
          ? cols[findIndex(headerMap, "location")]?.trim() || ""
          : "",
        expiry: hasHeader(headerMap, "expiry")
          ? cols[findIndex(headerMap, "expiry")]?.trim() || ""
          : "",
        company: hasHeader(headerMap, "company")
          ? cols[findIndex(headerMap, "company")]?.trim() || ""
          : "",
      };
      const rowErrors: string[] = [];
      if (!row.barcode) rowErrors.push("Missing barcode");
      if (!row.name) rowErrors.push("Missing name");
      if (!row.purchasePrice) rowErrors.push("Missing purchase price");
      else if (isNaN(Number(row.purchasePrice)) || Number(row.purchasePrice) < 0)
        rowErrors.push("Invalid purchase price");
      if (row.salePrice && (isNaN(Number(row.salePrice)) || Number(row.salePrice) < 0)) {
        rowErrors.push("Invalid sale price");
      } else if (
        row.salePrice &&
        Number(row.salePrice) > 0 &&
        Number(row.salePrice) <= Number(row.purchasePrice)
      ) {
        rowErrors.push("Sale price must be greater than purchase price");
      }
      if (rowErrors.length > 0) row.error = rowErrors.join("; ");
      rows.push(row);
    }
    return { errors, rows };
  }

  function findIndex(map: Map<number, string>, key: string): number {
    for (const [idx, val] of map) {
      if (val === key) return idx;
    }
    return -1;
  }

  function hasHeader(map: Map<number, string>, key: string): boolean {
    return findIndex(map, key) !== -1;
  }

  function processFile(file: File) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = (ev.target?.result as string).replace(/^\uFEFF/, "");
      const result = parseCsvContent(text);
      if (result.errors.length > 0 && result.rows.length === 0) {
        toast.error(result.errors.join(". "));
        return;
      }
      setImportRows(result.rows);
      setImportOpen(true);
    };
    reader.readAsText(file);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
    e.target.value = "";
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please drop a .csv file");
      return;
    }
    processFile(file);
  }

  function parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          current += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          current += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          result.push(current);
          current = "";
        } else {
          current += ch;
        }
      }
    }
    result.push(current);
    return result;
  }

  function downloadSampleCsv() {
    const sample = `Barcode,Product Name,Purchase Price,Sale Price,Category,Location,Expiry,Company,Pack Size
123456,Panadol 500mg,80,100,Tablets,Shelf A1,2027-12-31,GSK,10
123457,Brufen 400mg,120,150,Capsules,Shelf B2,2028-06-15,Abbott,20
123458,Augmentin 1g,250,300,Tablets,Shelf A3,2027-09-01,GSK,14`;
    const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_import.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport() {
    setImportImporting(true);
    setImportProgress({ done: 0, total: importRows.length });
    const results: ImportRowResult[] = importRows.map((row) => ({
      rowNum: row.rowNum,
      barcode: row.barcode,
      name: row.name,
      status: "pending" as const,
    }));
    setImportResults(results);
    setImportOpen(false);

    for (let i = 0; i < importRows.length; i++) {
      const row = importRows[i];
      if (row.error) {
        results[i] = { ...results[i], status: "rejected", message: row.error };
        setImportProgress((p) => ({ ...p, done: p.done + 1 }));
        setImportResults([...results]);
        continue;
      }
      if (row.company && !knownCompanyNames.has(row.company.toLowerCase())) {
        results[i] = {
          ...results[i],
          status: "rejected",
          message: `Unknown company "${row.company}" — add it on the Companies page first`,
        };
        setImportProgress((p) => ({ ...p, done: p.done + 1 }));
        setImportResults([...results]);
        continue;
      }
      try {
        await api.products.create({
          barcode: row.barcode,
          name: row.name,
          company: row.company || undefined,
          category: row.category || undefined,
          location: row.location || undefined,
          purchasePrice: Number(row.purchasePrice),
          salePrice: Number(row.salePrice) || 0,
          expiry: row.expiry || undefined,
        });
        results[i] = { ...results[i], status: "completed" };
      } catch (err) {
        results[i] = {
          ...results[i],
          status: "rejected",
          message: err instanceof Error ? err.message : "API error",
        };
      }
      setImportProgress((p) => ({ ...p, done: p.done + 1 }));
      setImportResults([...results]);
    }

    setImportImporting(false);
    setImportRows([]);
    queryClient.invalidateQueries({ queryKey: ["products"] });

    const completed = results.filter((r) => r.status === "completed").length;
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed === 0) {
      toast.success(`${completed} products imported successfully`);
    } else {
      toast.error(`${completed} imported, ${failed} failed`);
    }
  }

  const columns = [
    {
      key: "barcode",
      header: "Barcode",
      cell: (p: Product) => (
        <span className="font-mono text-[11px] text-text-secondary">{p.barcode}</span>
      ),
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      sortKey: "name",
      cell: (p: Product) => (
        <span
          className={`text-xs ${p.active ? "font-medium text-text-primary" : "text-text-secondary line-through"}`}
        >
          {p.name}
        </span>
      ),
    },
    {
      key: "company",
      header: "Company",
      cell: (p: Product) => (
        <span className="text-[11px] text-text-secondary">{p.company || "—"}</span>
      ),
    },
    {
      key: "category",
      header: "Category",
      cell: (p: Product) => (
        <span className="text-[10px] text-text-secondary bg-surface-2 px-1.5 py-0.5 rounded">
          {p.category || "\u2014"}
        </span>
      ),
    },
    {
      key: "location",
      header: "Location",
      cell: (p: Product) => (
        <span className="text-[11px] font-mono text-text-secondary">{p.location || "\u2014"}</span>
      ),
    },
    {
      key: "prices",
      header: "Prices",
      sortable: true,
      sortKey: "salePrice",
      cell: (p: Product) => {
        const allPrices = (p as any).prices as
          { purchasePrice: number; salePrice: number; label?: string }[] | undefined;
        const tiers = allPrices ?? [];
        // Tiers arrive oldest-first; the most recently added tier is the one
        // the admin is most likely to sell at, so it gets the primary styling.
        const newestTier = tiers.length > 0 ? tiers[tiers.length - 1] : null;
        const otherTiers = newestTier ? tiers.slice(0, -1) : [];
        return (
          <div className="flex flex-col gap-1">
            <span className="font-mono text-xs font-bold text-accent">
              {formatCurrency(newestTier ? newestTier.salePrice : p.sale_price)}
            </span>
            {(newestTier || otherTiers.length > 0) && (
              <div className="flex flex-wrap gap-1">
                {newestTier && (
                  <span
                    className="text-[9px] font-mono text-text-secondary bg-surface-2 px-1 rounded"
                    title="Standard price"
                  >
                    Std {formatCurrency(p.sale_price)}
                  </span>
                )}
                {[...otherTiers].reverse().map((pt, i) => (
                  <span
                    key={i}
                    className="text-[9px] font-mono text-text-secondary bg-surface-2 px-1 rounded"
                    title={pt.label || "Price tier"}
                  >
                    {formatCurrency(pt.salePrice)}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "",
      cell: (p: Product) => (
        <div className="flex items-center gap-0.5 justify-end">
          {p.active ? (
            <>
              <button
                onClick={() => setViewProduct(p)}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-brand hover:bg-brand/10 transition-colors"
                title="View details"
              >
                <Eye className="h-4 w-4" />
              </button>
              <button
                onClick={() => openEdit(p)}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-brand hover:bg-brand/10 transition-colors"
                title="Edit"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setArchiveTargetId(p.id);
                  setArchivePasswordOpen(true);
                }}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-warning hover:bg-warning/10 transition-colors"
                title="Archive"
              >
                <Archive className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setRestoreTargetId(p.id);
                  setRestorePasswordOpen(true);
                }}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-success hover:bg-success/10 transition-colors"
                title="Restore"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setHardDeleteTargetId(p.id);
                  setHardDeletePasswordOpen(true);
                }}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-danger hover:bg-danger/10 transition-colors"
                title="Delete Permanently"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      ),
    },
  ];

  function handleExportPDF() {
    downloadPDF(
      `products_${new Date().toISOString().split("T")[0]}.pdf`,
      "Products List",
      [
        "Barcode",
        "Name",
        "Company",
        "Category",
        "Location",
        "Sale Price",
        "Purchase Price",
        "Stock",
        "Expiry",
        "Status",
      ],
      products.map((p: Product) => [
        p.barcode,
        p.name,
        p.company,
        p.category,
        p.location,
        p.sale_price,
        p.purchase_price,
        p.stock_qty,
        p.expiry || "",
        p.active ? "Active" : "Archived",
      ])
    );
  }
  function handleExportCSV() {
    downloadCSV(
      `products_${new Date().toISOString().split("T")[0]}.csv`,
      [
        "Barcode",
        "Name",
        "Company",
        "Category",
        "Location",
        "Sale Price",
        "Purchase Price",
        "Stock",
        "Expiry",
        "Status",
      ],
      products.map((p: Product) => [
        p.barcode,
        p.name,
        p.company,
        p.category,
        p.location,
        p.sale_price,
        p.purchase_price,
        p.stock_qty,
        p.expiry || "",
        p.active ? "Active" : "Archived",
      ])
    );
  }
  useModuleShortcuts({
    onAdd: () => setOpen(true),
    onSearch: () => searchRef.current?.focus(),
    onExportPDF: handleExportPDF,
    onExportCSV: handleExportCSV,
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div className="space-y-0.5">
          <h1 className="text-base font-semibold text-text-primary tracking-tight">Products</h1>
          <p className="text-xs text-text-secondary">Manage your pharmacy inventory</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCatEditingId(null);
              setCatName("");
              setCatSearch("");
              setCatOpen(true);
            }}
          >
            <Tags className="h-3.5 w-3.5 mr-1" /> Categories
          </Button>
          <Button onClick={openAdd} className="gap-1.5" size="sm">
            <Plus className="h-3.5 w-3.5" /> Add Product <ShortcutHint shortcut="N" />
          </Button>
        </div>
      </div>

      {addedId && (
        <div className="mb-4 p-3 rounded-lg border border-success/20 bg-success/5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <p className="text-xs text-text-primary font-medium">Product added successfully</p>
          </div>
          <div className="flex items-center gap-2">
            {lastAddedProduct && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setPrintBarcode(lastAddedProduct);
                }}
              >
                <Barcode className="h-3.5 w-3.5 mr-1" /> Print Barcode
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAddedId(null);
                openAdd();
              }}
            >
              Add Another
            </Button>
            <Button size="sm" onClick={() => setAddedId(null)}>
              Done
            </Button>
          </div>
        </div>
      )}

      {/* Products Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2 flex-1 max-w-xl">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
            <Input
              ref={searchRef}
              autoFocus
              placeholder="Search products or scan barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && search.trim()) {
                  const product = await api.products.getByBarcode(search.trim());
                  if (product) {
                    toast.success(`Found: ${product.name}`);
                    setSearch(product.barcode);
                  }
                }
              }}
              className="pl-10 h-10 rounded-full border border-border/80 bg-surface shadow-xs text-xs focus-visible:ring-2 focus-visible:ring-[#4A25E1]/25"
            />
          </div>
          <Select
            value={
              sortBy === "updatedAt"
                ? sortOrder === "desc"
                  ? "updated"
                  : "updated_old"
                : sortBy === "createdAt"
                  ? sortOrder === "desc"
                    ? "recent"
                    : "oldest"
                  : sortBy === "name"
                    ? sortOrder === "asc"
                      ? "name_asc"
                      : "name_desc"
                    : "custom"
            }
            onValueChange={(val) => {
              if (val === "updated") { setSortBy("updatedAt"); setSortOrder("desc"); }
              else if (val === "recent") { setSortBy("createdAt"); setSortOrder("desc"); }
              else if (val === "oldest") { setSortBy("createdAt"); setSortOrder("asc"); }
              else if (val === "name_asc") { setSortBy("name"); setSortOrder("asc"); }
              else if (val === "name_desc") { setSortBy("name"); setSortOrder("desc"); }
              setPage(1);
            }}
          >
            <SelectTrigger className="h-10 w-[140px] rounded-full border border-border/80 bg-surface shadow-xs text-xs shrink-0">
              <ArrowUpDown className="h-3.5 w-3.5 mr-1 text-text-secondary shrink-0" />
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="updated">Recently updated</SelectItem>
              <SelectItem value="recent">Recent first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="name_asc">Name (A-Z)</SelectItem>
              <SelectItem value="name_desc">Name (Z-A)</SelectItem>
              {sortBy !== "createdAt" && sortBy !== "name" && sortBy !== "updatedAt" && (
                <SelectItem value="custom">Sort: {sortBy} ({sortOrder})</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className={cn("rounded-xl shadow-xs", showArchived ? "border-[#4A25E1] text-[#4A25E1] dark:border-[#754BFB] dark:text-[#754BFB]" : "")}
            onClick={() => setShowArchived(!showArchived)}
          >
            <Archive className="h-3.5 w-3.5 mr-1" />
            Archived
          </Button>
          <ExportButton type="csv" onClick={handleExportCSV} />
          <ExportButton type="pdf" onClick={handleExportPDF} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            variant="brand"
            size="sm"
            className="rounded-xl shadow-xs"
            onClick={() => {
              setImportOpen(true);
              setImportRows([]);
            }}
          >
            <Upload className="h-3.5 w-3.5 mr-1" /> Import CSV
          </Button>
          <Button variant="outline" size="sm" className="rounded-xl shadow-xs" onClick={() => setPrintBarcode({})}>
            <Barcode className="h-3.5 w-3.5 mr-1" /> Print Barcode
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        <DataTable
          columns={columns}
          data={products}
          loading={isLoading}
          keyExtractor={(p: Product) => p.id}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
        />
        
        {/* Pagination Bar */}
        <div className="rounded-2xl border border-border/80 bg-surface p-3 px-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs text-text-secondary">
            <span>
              Showing {meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1} to{" "}
              {Math.min(meta.page * meta.limit, meta.total)} of {meta.total} entries
            </span>
            <div className="flex items-center gap-2">
              <span>Per page:</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="bg-surface-2 text-text-primary border border-border rounded-lg px-2 py-1 text-xs outline-none cursor-pointer"
              >
                {[10, 20, 30, 50, 100].map((val) => (
                  <option key={val} value={val}>
                    {val}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-xl shadow-xs"
            >
              Previous
            </Button>
            <div className="text-xs font-semibold text-text-primary px-2">
              Page {meta.page} of {meta.totalPages || 1}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page >= (meta.totalPages || 1)}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-xl shadow-xs"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={importOpen}
        onOpenChange={(v) => {
          if (!v) {
            setImportRows([]);
          }
          setImportOpen(v);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Import Products</DialogTitle>
          </DialogHeader>
          {importRows.length === 0 ? (
            <div className="px-5 pb-5">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                className="border-2 border-dashed border-border rounded-lg p-8 flex flex-col items-center justify-center gap-3 text-center cursor-pointer hover:border-accent/50 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-8 w-8 text-text-secondary" />
                <div>
                  <p className="text-xs font-medium text-text-primary">
                    Drag & drop your CSV file here
                  </p>
                  <p className="text-[11px] text-text-secondary mt-0.5">or click to browse files</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadSampleCsv();
                  }}
                >
                  <Download className="h-3.5 w-3.5 mr-1" /> Download Sample
                </Button>
                <p className="text-[10px] text-text-secondary/60">
                  Supports: barcode, name, purchase price, sale price, category, location, expiry,
                  company, pack size
                </p>
              </div>
            </div>
          ) : (
            <div className="px-5 pb-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-text-secondary">{importRows.length} product(s) found</p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setImportRows([]);
                  }}
                >
                  Choose different file
                </Button>
              </div>
              {importRows.some((r) => r.error) && (
                <div className="p-2.5 rounded-lg bg-danger/5 border border-danger/20 text-[11px] text-danger">
                  {importRows.filter((r) => r.error).length} row(s) have errors and will be skipped
                </div>
              )}
              <div className="max-h-60 overflow-y-auto rounded-lg border border-border text-xs">
                <table className="w-full">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        #
                      </th>
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        Barcode
                      </th>
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        Name
                      </th>
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        Purchase
                      </th>
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        Sale
                      </th>
                      <th className="text-left p-2 font-medium text-text-secondary text-[10px] uppercase tracking-wider">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 50).map((row, i) => (
                      <tr
                        key={i}
                        className={`border-t border-border ${row.error ? "bg-danger/5" : ""}`}
                      >
                        <td className="p-2 text-text-secondary">{row.rowNum}</td>
                        <td className="p-2 font-mono text-text-primary">{row.barcode}</td>
                        <td className="p-2 text-text-primary font-medium">{row.name}</td>
                        <td className="p-2 text-text-secondary">{row.purchasePrice}</td>
                        <td className="p-2 text-text-secondary">{row.salePrice || "\u2014"}</td>
                        <td className="p-2">
                          {row.error ? (
                            <span className="text-danger text-[10px]" title={row.error}>
                              Error
                            </span>
                          ) : (
                            <span className="text-success text-[10px]">Valid</span>
                          )}

                          {importImporting && (
                            <div className="mb-4 p-3 rounded-lg border border-accent/20 bg-accent/5">
                              <div className="flex items-center justify-between mb-2">
                                <p className="text-xs font-medium text-text-primary">
                                  Importing products... {importProgress.done} /{" "}
                                  {importProgress.total}
                                </p>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-[10px]"
                                  onClick={() => setImportResultsOpen(true)}
                                >
                                  View Details
                                </Button>
                              </div>
                              <div className="h-1.5 rounded-full bg-border overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-accent transition-all duration-300"
                                  style={{
                                    width: `${importProgress.total > 0 ? (importProgress.done / importProgress.total) * 100 : 0}%`,
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          {!importImporting && importResults.length > 0 && (
                            <div className="mb-4 p-3 rounded-lg border border-border bg-surface-2 flex items-center justify-between">
                              <p className="text-xs text-text-secondary">
                                Last import:{" "}
                                {importResults.filter((r) => r.status === "completed").length}{" "}
                                completed,{" "}
                                {importResults.filter((r) => r.status === "rejected").length} failed
                              </p>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 text-[10px]"
                                onClick={() => setImportResultsOpen(true)}
                              >
                                View Details
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {importRows.length > 50 && (
                  <p className="text-center text-text-secondary p-2 text-[10px]">
                    ...and {importRows.length - 50} more
                  </p>
                )}
              </div>
              <Button
                className="w-full"
                disabled={importImporting || importRows.length === 0}
                onClick={handleImport}
              >
                {importImporting
                  ? `Importing ${importRows.length} products...`
                  : `Import ${importRows.filter((r) => !r.error).length} Valid Product${importRows.filter((r) => !r.error).length !== 1 ? "s" : ""}`}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) {
            setEditingId(null);
          }
          setOpen(v);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Product" : "Add Product"}</DialogTitle>
          </DialogHeader>
          <div className="px-5 pb-5 space-y-3 max-h-[65vh] overflow-y-auto">
            <div className="space-y-1">
              <Label>Barcode</Label>
              <Input
                ref={barcodeInputRef}
                value={form.barcode}
                onChange={(e) => {
                  setForm({ ...form, barcode: e.target.value });
                  checkBarcode(e.target.value);
                }}
                className="font-mono"
              />
              {barcodeExists && <p className="text-[11px] text-danger mt-0.5">{barcodeExists}</p>}
            </div>
            <div className="space-y-1">
              <Label>Name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Company</Label>
                <SearchableSelect
                  options={companyOptions}
                  value={form.company}
                  onChange={(v) => setForm({ ...form, company: v })}
                  placeholder="Search companies"
                />
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <SearchableSelect
                  options={categoryOptions}
                  value={form.category}
                  onChange={(v) => setForm({ ...form, category: v })}
                  placeholder="Search categories"
                  clearable
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Location</Label>
              <Input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Shelf A1"
              />
            </div>
            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Purchase Price</Label>
                  <Input
                    type="number"
                    min="0"
                    value={form.purchasePrice}
                    onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Sale Price</Label>
                  <Input
                    type="number"
                    min="0"
                    value={form.salePrice}
                    onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                    aria-invalid={invalidBaseSalePrice}
                  />
                  {invalidBaseSalePrice ? (
                    <p className="text-[11px] text-danger" role="alert">
                      Sale price must be greater than purchase price (
                      {formatCurrency(Number(form.purchasePrice))}).
                    </p>
                  ) : (
                    <p className="text-[11px] text-text-secondary">
                      Leave blank or enter 0 to calculate automatically.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="border border-border rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">Additional Price Tiers</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addPriceTier}
                  className="h-7 gap-1"
                >
                  <Plus className="h-3 w-3" /> Add Tier
                </Button>
              </div>
              {form.prices.length === 0 && (
                <p className="text-[11px] text-text-secondary">No additional prices.</p>
              )}
              {form.prices.length > 0 && (
                <p className="text-[11px] text-text-secondary">
                  Leave a tier sale price blank or enter 0 to calculate it automatically.
                </p>
              )}
              {form.prices.map((pt, i) => (
                <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-surface-2">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[10px] text-text-secondary">Purchase</Label>
                      <Input
                        type="number"
                        min="0"
                        value={pt.purchasePrice}
                        onChange={(e) => updatePriceTier(i, "purchasePrice", e.target.value)}
                        className="h-7 text-[11px]"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-text-secondary">Sale</Label>
                      <Input
                        type="number"
                        min="0"
                        value={pt.salePrice}
                        onChange={(e) => updatePriceTier(i, "salePrice", e.target.value)}
                        className="h-7 text-[11px]"
                        aria-invalid={invalidTierSalePrices[i]}
                      />
                      {invalidTierSalePrices[i] && (
                        <p className="mt-1 text-[10px] text-danger" role="alert">
                          Must exceed {formatCurrency(Number(pt.purchasePrice))}.
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => removePriceTier(i)}
                    className="h-8 w-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-danger hover:bg-danger/10 transition-colors mt-3 shrink-0"
                    title="Remove tier"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <Button
              className="w-full mt-1"
              disabled={
                !form.name ||
                !form.purchasePrice ||
                hasInvalidSalePrice ||
                createMutation.isPending ||
                updateMutation.isPending
              }
              onClick={() => (editingId ? updateMutation.mutate() : createMutation.mutate())}
            >
              {createMutation.isPending || updateMutation.isPending
                ? "Saving..."
                : editingId
                  ? "Update Product"
                  : "Add Product"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={catOpen}
        onOpenChange={(v) => {
          if (!v) {
            setCatEditingId(null);
            setCatName("");
          }
          setCatOpen(v);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tags className="h-4 w-4 text-accent" />
              Manage Categories
            </DialogTitle>
          </DialogHeader>
          <div className="px-5 pb-5 space-y-3">
            <div className="flex items-center gap-2">
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder={catEditingId ? "Edit category name..." : "New category name..."}
                autoFocus
              />
              <Button
                disabled={
                  !catName.trim() || catCreateMutation.isPending || catUpdateMutation.isPending
                }
                onClick={() =>
                  catEditingId ? catUpdateMutation.mutate() : catCreateMutation.mutate()
                }
                className="shrink-0"
              >
                {catCreateMutation.isPending || catUpdateMutation.isPending
                  ? "Saving..."
                  : catEditingId
                    ? "Update"
                    : "Add"}
              </Button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-secondary" />
              <Input
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Search categories..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1">
              {categories
                .filter(
                  (c: Category) =>
                    !catSearch || c.name.toLowerCase().includes(catSearch.toLowerCase())
                )
                .map((cat: Category) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5"
                  >
                    <span className="text-sm text-text-primary truncate">{cat.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setCatEditingId(cat.id);
                          setCatName(cat.name);
                        }}
                        className="h-6 w-6 rounded flex items-center justify-center text-text-secondary hover:text-accent hover:bg-accent/5 transition-colors"
                        title="Edit"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => setCatDeleteId(cat.id)}
                        className="h-6 w-6 rounded flex items-center justify-center text-text-secondary hover:text-danger hover:bg-danger/5 transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              {categories.length === 0 && (
                <p className="text-xs text-text-secondary text-center py-6">No categories yet.</p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <PasswordConfirmDialog
        open={archivePasswordOpen}
        onOpenChange={(v) => {
          if (!v) {
            setArchivePasswordOpen(false);
            setArchiveTargetId(null);
          }
        }}
        title="Archive Product"
        description="Enter admin password to archive this product."
        loading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiveTargetId) archiveMutation.mutate(archiveTargetId);
        }}
      />

      <PasswordConfirmDialog
        open={restorePasswordOpen}
        onOpenChange={(v) => {
          if (!v) {
            setRestorePasswordOpen(false);
            setRestoreTargetId(null);
          }
        }}
        title="Restore Product"
        description="Enter admin password to restore this archived product."
        confirmLabel="Restore"
        loading={restoreMutation.isPending}
        onConfirm={() => {
          if (restoreTargetId) restoreMutation.mutate(restoreTargetId);
        }}
      />

      <PasswordConfirmDialog
        open={hardDeletePasswordOpen}
        onOpenChange={(v) => {
          if (!v) {
            setHardDeletePasswordOpen(false);
            setHardDeleteTargetId(null);
          }
        }}
        title="Delete Product Permanently"
        description="This action cannot be undone. Enter admin password to permanently delete this product."
        confirmLabel="Delete Permanently"
        loading={hardDeleteMutation.isPending}
        onConfirm={() => {
          if (hardDeleteTargetId) hardDeleteMutation.mutate(hardDeleteTargetId);
        }}
      />

      <PasswordConfirmDialog
        open={!!catDeleteId}
        onOpenChange={(v) => {
          if (!v) setCatDeleteId(null);
        }}
        title="Delete Category"
        description="Enter admin password to delete this category. Products assigned to it will not be affected."
        confirmLabel="Delete"
        onConfirm={() => {
          if (catDeleteId) catDeleteMutation.mutate(catDeleteId);
        }}
        loading={catDeleteMutation.isPending}
      />

      <Dialog
        open={importResultsOpen}
        onOpenChange={(v) => {
          if (!v) setImportResultsOpen(v);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Import Results</DialogTitle>
          </DialogHeader>
          <div className="px-5 pb-5 max-h-80 overflow-y-auto space-y-1">
            {importResults.length === 0 ? (
              <p className="text-xs text-text-secondary text-center py-4">No import data.</p>
            ) : (
              importResults.map((r, i) => (
                <div
                  key={i}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    r.status === "completed"
                      ? "border-success/20 bg-success/5"
                      : r.status === "rejected"
                        ? "border-danger/20 bg-danger/5"
                        : "border-border bg-surface-2"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <span className="font-medium text-text-primary truncate block">{r.name}</span>
                    <span className="font-mono text-[10px] text-text-secondary">{r.barcode}</span>
                  </div>
                  <div className="shrink-0 ml-2 text-right">
                    <span
                      className={`text-[10px] font-medium ${
                        r.status === "completed"
                          ? "text-success"
                          : r.status === "rejected"
                            ? "text-danger"
                            : "text-text-secondary"
                      }`}
                    >
                      {r.status === "completed"
                        ? "Done"
                        : r.status === "rejected"
                          ? "Failed"
                          : "Pending"}
                    </span>
                    {r.message && (
                      <p
                        className="text-[9px] text-danger mt-0.5 max-w-[200px] truncate"
                        title={r.message}
                      >
                        {r.message}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <PrintBarcodeDialog
        open={!!printBarcode}
        onOpenChange={(v) => {
          if (!v) setPrintBarcode(null);
        }}
        barcode={printBarcode?.barcode}
        productName={printBarcode?.name || printBarcode?.productName}
      />

      {/* Product details viewer */}
      <Dialog open={!!viewProduct} onOpenChange={(v) => !v && setViewProduct(null)}>
        <DialogContent className="max-w-xl rounded-3xl max-h-[85vh] overflow-y-auto" aria-describedby={undefined}>
          <div className="px-6 py-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold font-display">
              <Eye className="h-5 w-5 text-brand" />
              Product Details
            </DialogTitle>
          </DialogHeader>

          {viewProduct && (
            <div className="space-y-5">
              {/* Product identity */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h3 className="text-xl font-bold font-display text-text-primary leading-tight">
                    {viewProduct.name}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-text-secondary">
                    <span className="font-mono">{viewProduct.barcode}</span>
                    <span>{viewProduct.company || "No company"}</span>
                    {viewProduct.category && <span>{viewProduct.category}</span>}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold",
                    !viewProduct.active
                      ? "bg-text-secondary/10 text-text-secondary"
                      : viewProduct.stock_qty <= 0
                      ? "bg-danger/10 text-danger"
                      : "bg-success/10 text-success"
                  )}
                >
                  {!viewProduct.active
                    ? "Archived"
                    : viewProduct.stock_qty <= 0
                    ? "Out of stock"
                    : "In stock"}
                </span>
              </div>

              {/* Key numbers: price is the hero */}
              <div className="grid grid-cols-3 gap-px rounded-2xl bg-border/60 border border-border/60 overflow-hidden">
                <div className="bg-surface px-4 py-3">
                  <p className="text-[11px] text-text-secondary">Sale price</p>
                  <p className="text-xl font-bold font-display text-text-primary tabular-nums">
                    {formatCurrency(viewProduct.sale_price)}
                  </p>
                </div>
                <div className="bg-surface px-4 py-3">
                  <p className="text-[11px] text-text-secondary">Purchase</p>
                  <p className="text-base font-semibold text-text-primary tabular-nums pt-0.5">
                    {formatCurrency(viewProduct.purchase_price)}
                  </p>
                </div>
                <div className="bg-surface px-4 py-3">
                  <p className="text-[11px] text-text-secondary">Stock on hand</p>
                  <p className="text-base font-semibold text-text-primary tabular-nums pt-0.5">
                    {viewProduct.stock_qty}
                  </p>
                </div>
              </div>

              {/* Remaining details */}
              <dl className="divide-y divide-border/60 rounded-2xl border border-border/60 overflow-hidden">
                {[
                  { label: "Location", value: viewProduct.location || "—" },
                  { label: "Markup", value: `${viewProduct.markup_percent}%` },
                  { label: "Batch #", value: viewProduct.batch_no || "—" },
                  { label: "Expiry", value: viewProduct.expiry || "—" },
                  { label: "Created", value: formatDate(viewProduct.created_at) },
                  ...(viewProduct.updated_at
                    ? [{ label: "Last updated", value: formatDate(viewProduct.updated_at) }]
                    : []),
                ].map(({ label, value }) => (
                  <div key={label} className="flex items-center justify-between gap-6 px-4 py-2.5 bg-surface">
                    <dt className="text-xs text-text-secondary shrink-0">{label}</dt>
                    <dd className="text-xs font-medium text-text-primary text-right">{value}</dd>
                  </div>
                ))}
              </dl>

              {/* Price tiers */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <h4 className="text-sm font-semibold text-text-primary">
                    Price tiers
                    {viewProduct.prices && viewProduct.prices.length > 0 && (
                      <span className="ml-1.5 text-xs font-normal text-text-secondary">
                        ({viewProduct.prices.length}
                        {viewProduct.prices.length === 1 ? " tier" : " tiers"})
                      </span>
                    )}
                  </h4>
                  <span className="text-[11px] text-text-secondary">Purchase → Sale</span>
                </div>
                {viewProduct.prices && viewProduct.prices.length > 0 ? (
                  <div className="rounded-2xl border border-border/60 overflow-hidden">
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-border/60">
                        {viewProduct.prices.map((tier, i) => (
                          <tr key={tier.id} className={i % 2 === 1 ? "bg-surface-2/40" : "bg-surface"}>
                            <td className="px-4 py-2.5 font-medium text-text-primary">{tier.label || "Tier"}</td>
                            <td className="px-4 py-2.5 font-mono text-text-secondary text-right tabular-nums">
                              {formatCurrency(tier.purchasePrice)}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-semibold text-text-primary text-right tabular-nums">
                              {formatCurrency(tier.salePrice)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-text-secondary px-1">
                    No additional price tiers — this product sells at its default sale price.
                  </p>
                )}
              </div>
            </div>
          )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
