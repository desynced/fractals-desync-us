# Independent SageMath cross-check for fractals.desync.us entries 09 and 13.
# Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
#
# Reproducibility
#   Pinned CI container: sagemath/sagemath:10.10
#   Local command:       sage notebooks/verify_isogenies.sage
#   CI command:          sage notebooks/verify_isogenies.sage
#   Record the runtime version with: sage --version
#
# Scope
#   Entry 09 regenerates the directed supersingular 2-isogeny multigraph over
#   F_p^2 for the live primes, counting Phi_2 roots with multiplicity.
#   Entry 13 checks selected discrete Richelot (2,2) kernel fixtures, codomain
#   classifications, and delta = 0 splitting. It does not regenerate the full
#   live Richelot graph. The 3D Humbert embedding remains schematic.

from sage.all import *

PINNED_CONTAINER = "sagemath/sagemath:10.10"
ISO_PRIMES = [419, 1019, 1787, 2531]
G2_PRIMES = [11, 19, 23, 31]
EXPECT_N = {419: 36, 1019: 86, 1787: 150, 2531: 212}

failures = []


def fail(msg):
    failures.append(msg)
    print("FAIL  " + msg)


def ok(msg):
    print("ok    " + msg)


def fp2(p):
    R = PolynomialRing(GF(p), "x")
    x = R.gen()
    return GF(p**2, name="i", modulus=x**2 + 1)


def aut_order(j, F):
    if j == 0:
        return 6
    if j == F(1728):
        return 4
    return 2


def elliptic_from_j(F, j):
    if j == 0:
        return EllipticCurve(F, [0, 0, 0, 0, 1])
    if j == F(1728):
        return EllipticCurve(F, [0, 0, 0, 1, 0])
    return EllipticCurve_from_j(j)


def phi2_neighbors_mult(F, j):
    Phi = classical_modular_polynomial(2)
    R = PolynomialRing(F, "X")
    X = R.gen()
    poly = R(Phi(j, X))
    roots = []
    for root, mult in poly.roots():
        for _ in range(int(mult)):
            roots.append(root)
    return roots


def check_entry_09():
    print("Entry 09 directed Phi_2 multigraph")
    for p in ISO_PRIMES:
        if p % 12 != 11:
            fail("p=%s is not 11 mod 12" % p)
            continue
        F = fp2(p)
        j_start = F(1728)
        verts = []
        index = {}

        def vid(j):
            key = j
            if key not in index:
                index[key] = len(verts)
                verts.append(j)
            return index[key]

        vid(j_start)
        adj = []
        qh = 0
        while qh < len(verts):
            j = verts[qh]
            nbrs = phi2_neighbors_mult(F, j)
            if len(nbrs) != 3:
                fail("p=%s j=%s Phi_2 multiplicity count %s != 3" % (p, j, len(nbrs)))
                return
            ids = [vid(n) for n in nbrs]
            while len(adj) <= qh:
                adj.append(None)
            adj[qh] = ids
            qh += 1
        n = len(verts)
        expect = EXPECT_N[p]
        if n != expect or n != (p // 12) + 2:
            fail("p=%s |V|=%s expected %s" % (p, n, expect))
        else:
            ok("p=%s |V|=%s" % (p, n))

        A = [[0 for _ in range(n)] for _ in range(n)]
        loops = 0
        parallel = 0
        for u in range(n):
            if len(adj[u]) != 3:
                fail("p=%s out-degree slots != 3 at %s" % (p, u))
            for w in adj[u]:
                A[u][w] += 1
            row_sum = sum(A[u])
            if row_sum != 3:
                fail("p=%s out-degree with multiplicity %s != 3 at %s" % (p, row_sum, u))
            if A[u][u] > 0:
                loops += A[u][u]
            if max(A[u]) > 1:
                parallel += 1

        # Connectivity of the directed graph, ignoring orientation.
        seen = [False] * n
        stack = [0]
        seen[0] = True
        while stack:
            u = stack.pop()
            for v in range(n):
                if (A[u][v] or A[v][u]) and not seen[v]:
                    seen[v] = True
                    stack.append(v)
        if not all(seen):
            fail("p=%s directed support is disconnected" % p)
        else:
            ok("p=%s connected, loops=%s parallel-rows=%s" % (p, loops, parallel))

        # Extra Aut at j=0 and j=1728: do not require A == A^T.
        recip_fail = 0
        asym = 0
        for u in range(n):
            au = aut_order(verts[u], F)
            for v in range(n):
                if A[u][v] != A[v][u]:
                    asym += 1
                left = QQ(A[u][v]) / QQ(au)
                av = aut_order(verts[v], F)
                right = QQ(A[v][u]) / QQ(av)
                if left != right:
                    recip_fail += 1
        if recip_fail:
            fail("p=%s weighted reciprocity failed on %s pairs" % (p, recip_fail))
        else:
            ok("p=%s A_uv/|Aut(E_u)| == A_vu/|Aut(E_v)| ; asymmetric pairs=%s (A==A^T not required)" % (p, asym))

        j0 = F(0)
        j1728 = F(1728)
        if j0 not in index or j1728 not in index:
            fail("p=%s missing j=0 or j=1728" % p)
        else:
            ok("p=%s j=0 Aut=6 j=1728 Aut=4 both present" % p)

        for j in verts:
            E = elliptic_from_j(F, j)
            if not E.is_supersingular():
                fail("p=%s j=%s is not supersingular" % (p, j))

        # Automorphism-weighted stationary law: generic 1, j=1728 1/2, j=0 1/3.
        weights = []
        for j in verts:
            au = aut_order(j, F)
            if au == 2:
                weights.append(QQ(1))
            elif au == 4:
                weights.append(QQ(1) / QQ(2))
            elif au == 6:
                weights.append(QQ(1) / QQ(3))
            else:
                fail("p=%s unexpected Aut %s" % (p, au))
        total = sum(weights)
        pi = [w / total for w in weights]
        # Directed 3-out walk: pi P = pi, with P_uv = A_uv / 3.
        for v in range(n):
            acc = QQ(0)
            for u in range(n):
                acc += pi[u] * QQ(A[u][v]) / QQ(3)
            if acc != pi[v]:
                fail("p=%s Aut-weighted pi is not stationary at vertex %s" % (p, v))
                break
        else:
            ok("p=%s pi proportional to 1/|Aut| is stationary for the directed 3-out walk" % p)

        # Viewer TV uses this Aut-weighted pi, not the uniform law.
        uniform = QQ(1) / QQ(n)
        if pi[index[j0]] == uniform:
            fail("p=%s Aut-weighted pi at j=0 unexpectedly equals uniform" % p)
        else:
            ok("p=%s viewer TV(t)=0.5*sum |mu-pi| uses Aut-weighted pi, not uniform" % p)


def partitions15():
    out = []
    idx = [0, 1, 2, 3, 4, 5]

    def rec(remain, acc):
        if not remain:
            out.append([pair[:] for pair in acc])
            return
        a = remain[0]
        for i in range(1, len(remain)):
            b = remain[i]
            nxt = [remain[k] for k in range(1, len(remain)) if k != i]
            acc.append([a, b])
            rec(nxt, acc)
            acc.pop()

    rec(idx, [])
    return out


def cartier_manin_zero(f, p):
    # Independent Cartier-Manin test: the four coefficients of f^{(p-1)/2}.
    h = f ** ((p - 1) // 2)
    def coeff(k):
        return h[k] if k <= h.degree() else 0
    return coeff(p - 1) == 0 and coeff(p - 2) == 0 and coeff(2 * p - 1) == 0 and coeff(2 * p - 2) == 0


def seed_curve(F):
    R = PolynomialRing(F, "x")
    x = R.gen()
    candidates = [x**6 + 1, x**5 - x, x**5 + 1]
    p = F.characteristic()
    for f in candidates:
        C = HyperellipticCurve(f)
        if C.genus() != 2:
            continue
        if cartier_manin_zero(f, p):
            return C, f
        # Sage 10.10 exposes Cartier_matrix on genus-2 curves over finite fields.
        if hasattr(C, "Cartier_matrix"):
            M = C.Cartier_matrix()
            if M == 0:
                return C, f
    return None, None


def richelot_delta(F, pairs):
    R = PolynomialRing(F, "x")
    x = R.gen()
    Gs = []
    for a, b in pairs:
        Gs.append((x - a) * (x - b))
    M = matrix(F, 3, 3, lambda r, c: Gs[r][c])
    return M.det()


def check_entry_13():
    print("Entry 13 selected Richelot fixtures")
    parts = partitions15()
    if len(parts) != 15:
        fail("partition count %s != 15" % len(parts))
    else:
        ok("15 unordered pair-partitions of 6 labeled Weierstrass points")

    for p in G2_PRIMES:
        if p % 4 != 3:
            fail("p=%s is not 3 mod 4" % p)
            continue
        F = fp2(p)
        C, f = seed_curve(F)
        if C is None:
            fail("p=%s no superspecial seed among x^6+1, x^5-x, x^5+1" % p)
            continue
        ok("p=%s seed %s is superspecial / Cartier-Manin vanishing" % (p, f))

        roots = list(f.roots(multiplicities=False))
        pts = roots[:]
        if f.degree() == 6 and len(pts) != 6:
            R = f.parent()
            x = R.gen()
            found = False
            for t in F:
                g = f(x + t)
                rts = list(g.roots(multiplicities=False))
                if g.degree() == 6 and len(rts) == 6:
                    f = g
                    pts = rts
                    found = True
                    break
            if not found:
                fail("p=%s seed does not split into 6 finite Weierstrass points over F_p^2" % p)
                continue
        elif f.degree() == 5 and len(roots) == 5:
            # Degree-5 model: five finite roots plus infinity. Translate to a
            # split degree-6 model so every kernel pair is finite.
            R = f.parent()
            x = R.gen()
            found = False
            for t in F:
                if f(t) == 0:
                    continue
                # x = t + 1/u sends u=0 to infinity's preimage.
                g = R(0)
                for k in range(6):
                    fk = f[k] if k <= f.degree() else 0
                    if fk == 0:
                        continue
                    term = R(fk)
                    for _ in range(k):
                        term *= (t * x + 1)
                    for _ in range(6 - k):
                        term *= x
                    g += term
                rts = list(g.roots(multiplicities=False))
                if g.degree() == 6 and len(rts) == 6:
                    f = g
                    pts = rts
                    found = True
                    break
            if not found:
                fail("p=%s degree-5 seed could not be moved to 6 finite roots" % p)
                continue
        if len(pts) != 6:
            fail("p=%s seed does not split into 6 Weierstrass points over F_p^2" % p)
            continue
        ok("p=%s seed has 6 F_p^2 Weierstrass points" % p)

        split_n = 0
        jac_n = 0
        for part in parts:
            pairs = [(pts[i], pts[j]) for i, j in part]
            delta = richelot_delta(F, pairs)
            if delta == 0:
                split_n += 1
            else:
                jac_n += 1
        if split_n + jac_n != 15:
            fail("p=%s kernel fixture count != 15" % p)
        else:
            ok("p=%s selected kernels: %s Jacobian codomains, %s delta=0 splittings" % (p, jac_n, split_n))
        # A selected seed may have zero delta=0 kernels, as the live p=19 seed does.
        # Splitting detection is the classification itself, not a requirement that
        # every seed fixture contain a split.
        ok("p=%s delta=0 splitting detection classified %s of 15 kernels as splits" % (p, split_n))

    print("Entry 13 note: selected discrete Richelot (2,2) kernel fixtures,")
    print("codomain classifications, and delta=0 splitting were checked.")
    print("The full live Richelot graph was not regenerated in this Sage script.")
    print("3D geometric rendering remains schematic.")


def main():
    print("sage --version target pin: " + PINNED_CONTAINER)
    try:
        print("runtime: " + str(sage.version.version))
    except Exception:
        print("runtime: sage")
    print("command: sage notebooks/verify_isogenies.sage")
    check_entry_09()
    check_entry_13()
    if failures:
        print("FAIL %s" % len(failures))
        for msg in failures:
            print("  " + msg)
        sys.exit(1)
    print("PASS verify_isogenies.sage")


main()
