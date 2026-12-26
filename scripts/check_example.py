"""Rebuild the EU's own worked examples (Guidance No. 5d, section 4) from their inputs.

Nothing here is rounded until the end, so small gaps against the printed tables are expected and shown.
Benchmarks come from the official workbook, not from the guidance.
"""
import openpyxl

sheet = openpyxl.load_workbook("data/raw/eu_benchmarks_20260206.xlsx", data_only=True)["Benchmarks"]
column_a = {}
code = None
for cn, _, a, a_route, _, _ in sheet.iter_rows(min_row=2, max_col=6, values_only=True):
    code = str(cn) if cn else code
    if a is not None:
        column_a[code, (a_route or "").strip("()")] = float(a)


def allowance(own, inputs):
    """Equation 4: the last step's benchmark plus each input's allowance times tonnes used per tonne made."""
    return own + sum(tonnes * value for tonnes, value in inputs)


# Example 1: blast furnace, carbon steel. 10,000 t of rails imported in 2027
sinter, pig_iron, crude, products = 5_600_000, 4_000_000, 5_000_000, 4_800_000
a_sinter = column_a["26011200", ""]
a_pig = allowance(column_a["72011019", ""], [(sinter / pig_iron, a_sinter)])
a_crude = allowance(column_a["72071111", "C"], [(pig_iron / crude, a_pig)])
a_rails = allowance(column_a["73021022", ""], [(crude / products, a_crude)])
a_sheet = allowance(column_a["72081000", ""], [(crude / products, a_crude)])
direct, indirect = 7_387_085 / products, 132_797 / products
factor_2027, correction = 0.95, 1.0
exact = 10_000 * (direct + indirect - factor_2027 * correction * a_rails)
# The guidance rounds each figure to three decimals on the way
printed = 10_000 * (round(direct, 3) + round(indirect, 3)) - 10_000 * round(factor_2027 * round(a_rails, 3), 3)

print("Example 1, blast furnace")
for name, ours, theirs in (("pig iron", a_pig, 1.209), ("crude steel", a_crude, 1.156), ("sheets", a_sheet, 1.248),
                           ("rails", a_rails, 1.261), ("direct", direct, 1.539), ("indirect", indirect, 0.028)):
    print(f"  {name:12} {ours:.4f}  guidance {theirs}  {'match' if round(ours, 3) == theirs else 'DIFFERS'}")
print(f"  certificates, rounded like the guidance: {printed:.1f}   unrounded: {exact:.1f}   target 3,690")

# Example 2: electric furnace, stainless pipes. 100 t imported in 2027, from the tonnes on pages 49 and 50
slab_tonnes, inputs = 2_234_000, ((80_540, 1.189), (346_773, 2.390), (331_213, 1.142), (60_595, 1.361))  # page 49
slabs = allowance(0.128, [(tonnes / slab_tonnes, value) for tonnes, value in inputs])
pipes = allowance(0.057, [(1_227_000 / 1_133_000, slabs)])
PRINTED = 1.783  # page 50 prints this, but its own inputs add up to 1.803
emissions = 1.337 * 1.083 + 0.355
certificates = 100 * (PRINTED - round(factor_2027 * round(pipes, 3), 3))
print("Example 2, electric furnace")
print(f"  slabs {slabs:.4f} (guidance 0.748)  pipes {pipes:.4f} (0.867)  emissions {emissions:.4f} (1.783)")
print(f"  certificates {certificates:.1f}   target 95.9")

# Example 3: screws from bought rods
print(f"Example 3, screws: {allowance(0.038, [(1.176, 1.242)]):.4f} (1.499)  "
      f"stainless {allowance(0.038, [(1.220, 0.919)]):.4f} (1.159)")
assert round(printed) == 3690 and round(exact) == 3690 and round(certificates, 1) == 95.9
print("PASSED")
