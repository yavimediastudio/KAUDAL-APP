import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  CATEGORY_COLOR_MAP,
  SCHEMA_LIMITS,
  type Category,
  type CategoryColorToken,
  type CategoryInput,
  type FlowType,
  type Transaction,
} from '../types/finance';
import { formatCOP } from '../utils/format';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import {
  InteractiveDonutChart,
  type DonutSlice,
} from './charts/InteractiveDonutChart';
import { PeriodNavigator } from './PeriodNavigator';

interface CategoriesViewProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  categories: Category[];
  transactions: Transaction[];
  loading: boolean;
  onCreateCategory: (input: CategoryInput) => Promise<void>;
  onUpdateCategory: (
    categoryId: string,
    input: { name: string; colorToken: CategoryColorToken },
  ) => Promise<void>;
  onRequestDeleteCategory: (cat: Category) => void;
}

export function CategoriesView({
  period,
  onChangePeriod,
  categories,
  transactions,
  loading,
  onCreateCategory,
  onUpdateCategory,
  onRequestDeleteCategory,
}: CategoriesViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<FlowType>('expense');
  const [colorToken, setColorToken] = useState<CategoryColorToken>('forest');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [chartFlowType, setChartFlowType] = useState<FlowType>('expense');
  const [hoveredCatId, setHoveredCatId] = useState<string | null>(null);

  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const periodStatsByCategory = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const tx of transactions) {
      if (
        !isDateInPeriod(tx.date, periodBounds) ||
        tx.type === 'transfer' ||
        !tx.categoryId
      ) {
        continue;
      }
      const prev = map.get(tx.categoryId) ?? { total: 0, count: 0 };
      prev.total += tx.amount;
      prev.count += 1;
      map.set(tx.categoryId, prev);
    }
    return map;
  }, [transactions, periodBounds]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income'),
    [categories],
  );

  const chartData = useMemo(() => {
    const targetCats =
      chartFlowType === 'expense' ? expenseCategories : incomeCategories;
    const rows = targetCats
      .map((cat) => {
        const stats = periodStatsByCategory.get(cat.id) ?? {
          total: 0,
          count: 0,
        };
        return {
          cat,
          total: stats.total,
          count: stats.count,
          swatchHex:
            CATEGORY_COLOR_MAP[cat.colorToken]?.swatchHex ?? '#7A7167',
        };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total);

    const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
    const slices: DonutSlice[] = rows.map((r) => ({
      id: r.cat.id,
      label: r.cat.name,
      value: r.total,
      percentage:
        grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
      color: r.swatchHex,
      secondaryLabel: `${r.count} ${r.count === 1 ? 'mov.' : 'movs.'}`,
    }));

    return { rows, grandTotal, slices };
  }, [chartFlowType, expenseCategories, incomeCategories, periodStatsByCategory]);

  const openCreateForm = (initialType: FlowType = 'expense') => {
    setEditingCategory(null);
    setName('');
    setType(initialType);
    setColorToken(initialType === 'income' ? 'forest' : 'stone');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (cat: Category) => {
    setEditingCategory(cat);
    setName(cat.name);
    setType(cat.type);
    setColorToken(cat.colorToken);
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditingCategory(null);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = name.trim();

    if (trimmed.length < SCHEMA_LIMITS.CATEGORY_NAME_MIN) {
      setFormError('Escribe un nombre para la categoría.');
      return;
    }

    const duplicate = categories.some(
      (c) =>
        c.type === (editingCategory ? editingCategory.type : type) &&
        c.id !== editingCategory?.id &&
        c.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setFormError('Ya existe una categoría con ese nombre en este tipo.');
      return;
    }

    setSaving(true);
    try {
      if (editingCategory) {
        await onUpdateCategory(editingCategory.id, {
          name: trimmed,
          colorToken,
        });
      } else {
        await onCreateCategory({
          name: trimmed,
          type,
          colorToken,
        });
      }
      setFormOpen(false);
      setEditingCategory(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar la categoría.';
      setFormError(
        msg.startsWith('{')
          ? 'No pudimos guardar la categoría en la nube. Intenta nuevamente.'
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  const renderCategoryList = (
    title: string,
    flowType: FlowType,
    items: Category[],
  ) => {
    return (
      <section className="surface-card rounded-xl flex flex-col">
        <div className="px-6 py-4 border-b border-[#EFEAE1] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
              {title}
            </h2>
            <p className="text-xs text-[#6B645C] mt-0.5 num-tabular">
              {items.length}{' '}
              {items.length === 1 ? 'categoría' : 'categorías'} · Acumulado ·{' '}
              {periodBounds.label}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreateForm(flowType)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Agregar</span>
          </button>
        </div>

        {loading ? (
          <div className="divide-y divide-[#F0ECE4] p-6 space-y-4 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex justify-between pt-3 first:pt-0">
                <div className="h-4 w-36 bg-[#EFECE6] rounded" />
                <div className="h-4 w-24 bg-[#EFECE6] rounded" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#6B645C]">
            Aún no tienes categorías de {flowType === 'expense' ? 'gastos' : 'ingresos'}.
          </div>
        ) : (
          <div className="divide-y divide-[#F0ECE4]">
            {items.map((cat) => {
              const stats = periodStatsByCategory.get(cat.id) ?? {
                total: 0,
                count: 0,
              };
              const swatch =
                CATEGORY_COLOR_MAP[cat.colorToken]?.swatchHex ?? '#7A7167';
              const isHighlighted = hoveredCatId === cat.id;
              return (
                <div
                  key={cat.id}
                  onMouseEnter={() => {
                    if (stats.total > 0 && chartFlowType === flowType) {
                      setHoveredCatId(cat.id);
                    }
                  }}
                  onMouseLeave={() => setHoveredCatId(null)}
                  className={`px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                    isHighlighted ? 'bg-[#F7F4EE]' : 'hover:bg-[#FAF8F5]/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3 h-3 rounded-[2px] shrink-0"
                      style={{ backgroundColor: swatch }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">
                        {cat.name}
                      </p>
                      <p className="text-xs text-[#8C847A] num-tabular">
                        {stats.count}{' '}
                        {stats.count === 1 ? 'movimiento' : 'movimientos'} en el período
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`num-tabular text-sm font-medium ${
                        stats.total === 0
                          ? 'text-[#8C847A]'
                          : flowType === 'income'
                            ? 'text-[#166534]'
                            : 'text-[#1C1917]'
                      }`}
                    >
                      {formatCOP(stats.total)}
                    </span>

                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(cat)}
                        aria-label={`Editar categoría ${cat.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteCategory(cat)}
                        aria-label={`Eliminar categoría ${cat.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Organización del catálogo · {periodBounds.label}
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Categorías
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PeriodNavigator period={period} onChangePeriod={onChangePeriod} />
          <button
            type="button"
            onClick={() => openCreateForm('expense')}
            className="inline-flex items-center gap-2 px-4 h-10 text-sm font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Nueva categoría</span>
          </button>
        </div>
      </div>

      {/* Interactive Category Distribution Visual */}
      {!loading && (
        <section className="surface-card rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EFEAE1]">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                Distribución del período
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Participación de tus categorías en {periodBounds.label}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setChartFlowType('expense');
                  setHoveredCatId(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  chartFlowType === 'expense'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Gastos
              </button>
              <button
                type="button"
                onClick={() => {
                  setChartFlowType('income');
                  setHoveredCatId(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  chartFlowType === 'income'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Ingresos
              </button>
            </div>
          </div>

          {chartData.slices.length === 0 ? (
            <p className="text-sm text-[#6B645C] text-center py-8">
              Sin {chartFlowType === 'expense' ? 'gastos' : 'ingresos'} registrados en {periodBounds.label}.
            </p>
          ) : (
            <div className="pt-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-4 flex justify-center">
                <InteractiveDonutChart
                  slices={chartData.slices}
                  totalValue={chartData.grandTotal}
                  totalLabel={
                    chartFlowType === 'expense'
                      ? 'Total gastos'
                      : 'Total ingresos'
                  }
                  activeId={hoveredCatId}
                  onHoverChange={setHoveredCatId}
                  size={196}
                  thickness={24}
                />
              </div>
              <div
                className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                onMouseLeave={() => setHoveredCatId(null)}
              >
                {chartData.slices.slice(0, 8).map((slice) => {
                  const isActive = hoveredCatId === slice.id;
                  return (
                    <div
                      key={slice.id}
                      onMouseEnter={() => setHoveredCatId(slice.id)}
                      className={`p-3 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#F7F4EE] border-[#D5CCBF]'
                          : 'bg-[#FAF8F5]/65 border-[#EFEAE1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className="inline-flex items-center gap-2 font-medium text-[#1C1917] truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: slice.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{slice.label}</span>
                        </span>
                        <span className="num-tabular text-[#6B645C] shrink-0">
                          {slice.percentage}%
                        </span>
                      </div>
                      <p className="num-tabular text-sm font-semibold text-[#1C1917]">
                        {formatCOP(slice.value)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Two-column category groups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {renderCategoryList('Gastos', 'expense', expenseCategories)}
        {renderCategoryList('Ingresos', 'income', incomeCategories)}
      </div>

      {/* Create / Edit Category Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2
                id="category-modal-title"
                className="font-editorial text-xl font-medium text-[#1C1917]"
              >
                {editingCategory ? 'Editar categoría' : 'Nueva categoría'}
              </h2>
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Cerrar"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {!editingCategory && (
                <div>
                  <label className="block text-xs font-medium text-[#6B645C] mb-2">
                    Tipo de categoría
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE8] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setType('expense')}
                      className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        type === 'expense'
                          ? 'bg-white text-[#1C1917] shadow-xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      Gasto
                    </button>
                    <button
                      type="button"
                      onClick={() => setType('income')}
                      className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        type === 'income'
                          ? 'bg-white text-[#1C1917] shadow-xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      Ingreso
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="cat-name"
                    className="block text-xs font-medium text-[#6B645C]"
                  >
                    Nombre
                  </label>
                  <span className="text-[11px] num-tabular text-[#8C847A]">
                    {name.length}/{SCHEMA_LIMITS.CATEGORY_NAME_MAX}
                  </span>
                </div>
                <input
                  id="cat-name"
                  type="text"
                  maxLength={SCHEMA_LIMITS.CATEGORY_NAME_MAX}
                  placeholder="Ej. Educación, Mascotas, Dividendos"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6B645C] mb-2">
                  Tono indicador
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {CATEGORY_COLORS.map((c) => {
                    const selected = colorToken === c.token;
                    return (
                      <button
                        key={c.token}
                        type="button"
                        onClick={() => setColorToken(c.token)}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1C1917] bg-[#FAF8F5] text-[#1C1917]'
                            : 'border-[#E5DFD5] text-[#6B645C] hover:border-[#C7BEB2]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-[2px] flex items-center justify-center shrink-0"
                          style={{ backgroundColor: c.swatchHex }}
                        >
                          {selected && (
                            <Check className="w-2.5 h-2.5 text-white" />
                          )}
                        </span>
                        <span className="truncate">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-sm text-[#B91C1C]">
                  {formError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {saving
                    ? 'Guardando...'
                    : editingCategory
                      ? 'Guardar cambios'
                      : 'Crear categoría'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
