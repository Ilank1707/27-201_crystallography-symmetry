import type { ReactNode } from 'react';
import { POINT_GROUPS, SYMBOL_POSITIONS, SYSTEM_ORDER, groupOps } from '../math/pointGroups';
import { extractElements } from '../math/elements';
import { AxisGlyph } from '../components/Stereogram';
import { Card, HM, Paragraphs, Rich } from '../components/ui';

function Glyph({ symbol, color = 'var(--axis)' }: { symbol: string; color?: string }) {
  return (
    <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true" className="shrink-0">
      <AxisGlyph symbol={symbol} x={0} y={0} s={10} color={color} />
    </svg>
  );
}

function Row({ icon, name, children }: { icon: ReactNode; name: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[40px_minmax(0,1fr)] gap-x-3 border-t border-line py-3 first:border-t-0 first:pt-0">
      <div className="pt-0.5">{icon}</div>
      <div>
        <div className="font-semibold">{name}</div>
        <div className="mt-0.5 text-[15px] text-muted">{children}</div>
      </div>
    </div>
  );
}

export function Reference({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Rotation axes: 1, 2, 3, 4, 6">
        <Row icon={<span className="math text-2xl">1</span>} name="1: identity">
          A 360° turn. Every object has it; it adds nothing to the drawing.
        </Row>
        <Row icon={<Glyph symbol="2" />} name="2: 180° turn (lens)">
          About [001] (centre of the circle): (x, y, z) → (−x, −y, z), same hemisphere. About an axis in the paper: the point flips to the other hemisphere.
        </Row>
        <Row icon={<Glyph symbol="3" />} name="3: 120° turns (triangle)">
          Three equivalent positions around the axis. In cubic groups the 3-fold axes run along the body diagonals ⟨111⟩.
        </Row>
        <Row icon={<Glyph symbol="4" />} name="4: 90° turns (square)">
          Four positions around the axis. A 4-fold axis always contains a 2-fold (two 90° turns).
        </Row>
        <Row icon={<Glyph symbol="6" />} name="6: 60° turns (hexagon)">
          Six positions. Contains a 3-fold and a 2-fold. Only 1, 2, 3, 4 and 6 are compatible with a lattice.
        </Row>
        <div className="mt-2 rounded-xl bg-soft p-3 text-[15px]">
          <strong>Axis ⊥ paper vs. axis in the paper.</strong> A rotation keeps the coordinate along its axis and moves the other two. For an axis along [001], that kept coordinate is z, so points circle the centre and never change hemisphere. For an axis lying in the paper, z is one of the coordinates that moves: a 180° turn sends z → −z, so points cross into the other hemisphere.
        </div>
      </Card>

      <Card title="Mirrors, inversion and rotoinversion">
        <Row
          icon={
            <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true">
              <line x1="-14" y1="0" x2="14" y2="0" stroke="var(--mirror)" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
          }
          name="m: mirror plane (solid line)"
        >
          Reflection across a plane flips the coordinate along the plane’s normal. A mirror ⊥ [001] is the paper itself: the primitive is drawn bold and every point gains a partner directly below it (⊙). A vertical mirror is a straight line through the centre; an inclined one is a curved arc.
        </Row>
        <Row
          icon={
            <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true">
              <circle r="6" fill="var(--surface)" stroke="var(--inv)" strokeWidth="3" />
            </svg>
          }
          name={
            <>
              <HM s="-1" />: inversion centre (small circle)
            </>
          }
        >
          (x, y, z) → (−x, −y, −z). On the drawing a point jumps through the centre to the opposite spot and switches hemisphere.
        </Row>
        <Row icon={<Glyph symbol="-3" color="var(--roto)" />} name={<><HM s="-3" />: rotate 120°, then invert</>}>
          Equivalent to a 3-fold axis plus an inversion centre. 6 positions, alternating hemispheres.
        </Row>
        <Row icon={<Glyph symbol="-4" color="var(--roto)" />} name={<><HM s="-4" />: rotate 90°, then invert</>}>
          A genuinely new operation: neither 4 nor <HM s="-1" /> is present. Applying it twice gives a 2-fold rotation, hence the lens inside the open square.
        </Row>
        <Row icon={<Glyph symbol="-6" color="var(--roto)" />} name={<><HM s="-6" />: rotate 60°, then invert</>}>
          The same as 3/m: a 3-fold axis with a mirror perpendicular to it. <HM s="-2" /> would just be a mirror, so it is written m.
        </Row>
        <div className="mt-2 rounded-xl bg-soft p-3 text-[15px]">
          <strong>Handedness.</strong> Rotations are <span className="text-axis font-semibold">proper</span> (det = +1): a right hand stays a right hand. Mirrors, inversion and rotoinversions are <span className="text-roto font-semibold">improper</span> (det = −1): they turn a right hand into a left hand. Textbooks often mark such images with a comma.
        </div>
      </Card>

      <Card title="Combined symbols">
        <Row icon={<Glyph symbol="4/m" />} name={<><HM s="4/m" />: axis with a mirror ⊥ to it</>}>
          The slash means “perpendicular”. 4/m = a 4-fold along [001] plus the mirror in the plane of the paper. An even-fold axis with a ⊥ mirror always creates an inversion centre, shown as a dot inside the axis symbol.
        </Row>
        <Row icon={<span className="math text-xl">nmm</span>} name="nmm, n2m: mirrors or 2-folds in the other positions">
          Later positions describe other directions. In 4mm the mirrors contain the 4-fold axis (vertical lines on the stereogram). In 422 the 2-fold axes are ⊥ to the 4-fold (in the paper).
        </Row>
        <Row icon={<span className="math text-xl">full</span>} name="Short and full symbols">
          The short symbol leaves out elements that are implied. <HM s="4/mmm" /> is short for <HM s="4/m 2/m 2/m" />, <HM s="m-3m" /> for <HM s="4/m -3 2/m" />.
        </Row>
      </Card>

      <Card title="Reading a Hermann–Mauguin symbol">
        <Paragraphs
          className="text-[15px]"
          text={
            'Each position in the symbol describes the symmetry along one set of directions. Which directions depends on the crystal system. In each position you write the axis along that direction and, after a slash, a mirror perpendicular to it. A lone m means the direction is a mirror normal with no axis along it.'
          }
        />
        <table className="mt-3 w-full text-left text-[14.5px]">
          <thead className="text-[13px] text-muted">
            <tr>
              <th className="py-1 pr-2 font-semibold">System</th>
              <th className="py-1 font-semibold">Positions 1 · 2 · 3</th>
            </tr>
          </thead>
          <tbody>
            {SYSTEM_ORDER.map((s) => (
              <tr key={s} className="border-t border-line align-top">
                <td className="py-1.5 pr-2 capitalize">{s}</td>
                <td className="py-1.5">
                  <Rich text={SYMBOL_POSITIONS[s].join('  ·  ')} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Paragraphs
          className="mt-3 text-[15px]"
          text={
            'Example: $-42m$ is tetragonal, so it reads: $-4$ along [001]; 2 along ⟨100⟩; m ⊥ ⟨110⟩. The cubic symbol $m-3m$ reads: m ⊥ ⟨100⟩ (with the implied 4-fold), $-3$ along ⟨111⟩, m ⊥ ⟨110⟩. A 3 in the second position is the signature of a cubic group.'
          }
        />
      </Card>

      <Card title="Directions and planes">
        <Paragraphs
          className="text-[15px]"
          text={
            '- **[uvw]** is one direction; **⟨uvw⟩** is the whole family of symmetry-equivalent directions.\n- **(hkl)** is one plane; **{hkl}** is the family of equivalent planes.\n- A minus sign is written as a bar: [1-10] means u = 1, v = −1, w = 0.\n- In cubic crystals the direction [hkl] is perpendicular to the plane (hkl), so a mirror ⊥ [110] is the (110) plane. This also holds for the symmetry directions of tetragonal and orthorhombic point groups used here.\n- Axes are named by the direction they lie along; mirrors by the direction of their normal.\n\nThis app’s frame: [001] at the centre (towards you), [100] at the bottom, [010] to the right. Hexagonal and trigonal groups use a₁ = [100] at the bottom, with coordinate triplets written in hexagonal axes.'
          }
        />
      </Card>

      <Card title="Optional: from space groups to point groups">
        <details>
          <summary className="cursor-pointer text-[15px] font-medium">Show space-group notation</summary>
          <Paragraphs
            className="mt-3 text-[15px]"
            text={
              'A space-group symbol such as P4₂/mnm starts with a lattice letter: P (primitive), I (body-centred), F (face-centred), A/B/C (one face centred), R (rhombohedral). The rest uses the same positions as the point-group symbol, but allows two extra kinds of operation that include a translation:\n\n- **Screw axes** nₘ: rotate by 360°/n and translate by m/n of a lattice vector along the axis (2₁, 3₁, 4₂, 6₃, …).\n- **Glide planes** a, b, c, n, d: reflect and translate parallel to the plane.\n\nTo get the point group, drop the lattice letter, turn every screw axis into the plain rotation axis and every glide plane into m. So P4₂/mnm → $4/mmm$ and $Fd-3m$ → $m-3m$.'
            }
          />
        </details>
      </Card>

      <Card title="All 32 point groups" className="lg:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-[13px] text-muted">
              <tr>
                <th className="py-1.5 pr-3 font-semibold">System</th>
                <th className="py-1.5 pr-3 font-semibold">Short</th>
                <th className="py-1.5 pr-3 font-semibold">Full</th>
                <th className="py-1.5 pr-3 font-semibold">Schoenflies</th>
                <th className="py-1.5 pr-3 font-semibold">Order</th>
                <th className="py-1.5 pr-3 font-semibold">Centrosymmetric</th>
                <th className="py-1.5 font-semibold" />
              </tr>
            </thead>
            <tbody>
              {POINT_GROUPS.map((g, i) => {
                const first = i === 0 || POINT_GROUPS[i - 1].system !== g.system;
                const centro = extractElements(groupOps(g)).inversion;
                return (
                  <tr key={g.id} className={`${first ? 'border-t-2 border-line' : 'border-t border-line/60'}`}>
                    <td className="py-1.5 pr-3 capitalize text-muted">{first ? g.system : ''}</td>
                    <td className="py-1.5 pr-3 text-[18px] font-semibold">
                      <HM s={g.hm} />
                    </td>
                    <td className="py-1.5 pr-3">
                      <HM s={g.full} />
                    </td>
                    <td className="py-1.5 pr-3">{g.schoenflies}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{g.order}</td>
                    <td className="py-1.5 pr-3">{centro ? 'yes' : '—'}</td>
                    <td className="py-1.5 text-right">
                      <button type="button" onClick={() => onOpen(g.id)} className="min-h-9 rounded-lg px-2.5 text-sm font-medium text-axis hover:bg-soft">
                        Explore
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
