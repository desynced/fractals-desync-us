"""Independent checks for investigation INV-04-002 (methodVersion 1.0.0).

Run from the repository root:

    python3 -B work/investigations/entry-04/verify.py

Requires SymPy and NumPy. Reads pilot.csv next to this script (regenerate it
with: node work/investigations/entry-04/generate_pilot.mjs). Checks the
symbolic derivation, compares all 832 rows against an independent Hamilton
product + NumPy SVD computation, and classifies the step-3 agreement
exceptions with exact rational arithmetic on the decimal grid.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PILOT_CSV = os.path.join(HERE, "pilot.csv")
import csv
from collections import Counter
import numpy as np
import sympy as S

def check(cond, message):
    if not cond:
        raise ValueError(message)

def exact():
    # This basis is NOT orthonormal. Only use similarity-invariant tests here.
    # In the physical Euclidean coordinates i,j are orthonormal.
    a = 1 + S.sqrt(2)
    x = S.expand(a**2 + 3*a)
    g = S.expand(a**2 - 3*a)
    check(S.expand(x+1-a**3) == 0, "length")
    check(S.expand((1-x)/4+(5*a-2)/4+S.Rational(1,2))==0, "real part")
    # Directly check the map and its derivative in the orthonormal basis.
    b=S.sqrt(3*a)
    q0=S.Matrix([-S.Rational(1,2),a/2,b/2,0])
    q1=S.Matrix([-S.Rational(1,2),a/2,-b/2,0])
    c=S.Matrix([(5*a-2)/4,a,0,0])
    z=S.Matrix(S.symbols('w i j k'))
    F=S.Matrix([2*z[0]**2-z.dot(z),*(2*z[0]*z[1:,:])])+c
    D=F.jacobian(z)
    mats=[]
    for q,target in [(q0,q1),(q1,q0)]:
        vals=dict(zip(z,q))
        check((F.subs(vals)-target).applyfunc(S.expand)==S.zeros(4,1),"orbit")
        mats.append(D.subs(vals))
    # Use the basis 1, U=a*i+b*j, V=a*i-b*j, k to simplify powers.
    T=S.Matrix([[1,0,0,0],[0,a,a,0],[0,b,-b,0],[0,0,0,1]])
    check(S.simplify(T.det())!=0, "basis")
    d0=S.Matrix([[-1,-x,-g,0],[1,-1,0,0],[0,0,-1,0],[0,0,0,-1]])
    d1=S.Matrix([[-1,-g,-x,0],[0,-1,0,0],[1,0,-1,0],[0,0,0,-1]])
    for m,d in zip(mats,[d0,d1]):
        check((m*T-T*d).applyfunc(S.expand)==S.zeros(4),"similarity")
    m=(d1*d0).applyfunc(S.expand)
    l=S.symbols("t")
    check(S.expand(m[:3,:3].charpoly(l).as_expr()-(l-a**2)*(l**2+a**4))==0,"cubic")
    m4=(m**4).applyfunc(S.expand)
    ref=S.diag(a**8,a**8,a**8,1).applyfunc(S.expand)
    check(m4==ref,"fourth power")
    check((T*m4-ref*T).applyfunc(S.expand)==S.zeros(4),"Euclidean Jacobian")
    check(S.expand(a**4)==17+12*S.sqrt(2),"ratio")
    print('Exact orbit, symbolic derivative, two-step cubic and eight-step matrix verified.')
    print('J8 = diag(a^8, a^8, a^8, 1), scalar = a^12, ratio =', S.expand(a**4))

def mul(p,q):
    # Hamilton product. Does not use the JS derivative matrix.
    u,v=p[1:],q[1:]
    return np.r_[p[0]*q[0]-u@v, p[0]*v+q[0]*u+np.cross(u,v)]
def compare():
    maxerr=0.
    fd=Counter()
    with open(PILOT_CSV, newline='') as f:
        rows=list(csv.DictReader(f))
    check(len(rows)==832,'row count')
    for row in rows:
        q,c=[np.array([float(row[k+u]) for u in 'wxyz']) for k in 'qc']
        P=np.eye(4)
        scalar=1.
        for _ in range(int(row['n'])):
            scalar*=2*np.linalg.norm(q)
            P=np.array([mul(q,h)+mul(h,q) for h in P]) # each row is a tangent
            q=mul(q,q)+c
        top=np.linalg.svd(P,compute_uv=False)[0]
        for key,result in [('sigmaMax',top),('scalarOverestRatio',scalar/top)]:
            value=float(row[key])
            err=abs(value-result)/abs(result)
            check(err<1e-8, (row['case'],row['index'],key,err))
            maxerr=max(maxerr,err)
        fd[(row['case'],row['fdVerified'])]+=1
    print('All',len(rows),'rows agree within 1e-8 relative tolerance. Max relative discrepancy',maxerr)
    print('Separate JS finite-difference diagnostic by case and pass (1) or fail (0)',dict(fd))
    default=[r for r in rows if r['case'].startswith('reference-')]
    for n in ['1','2','3','5']:
        r=[float(x['scalarOverestRatio']) for x in default if x['n']==n]
        print('Seeded probes, n =',n,'min / max',min(r),max(r),'above 1+1e-10',sum(v>1+1e-10 for v in r))
    sweep=[r for r in rows if r['case']=='angular']
    best=max(sweep,key=lambda r: float(r['scalarOverestRatio']))
    print('Best 0.25-degree grid point',best['degrees'],best['scalarOverestRatio'])
if __name__=='__main__':
    exact()
    compare()

def third_step_test():
    # Read the physical decimals on the preset grid as exact rationals.
    from fractions import Fraction
    with open(PILOT_CSV, newline="") as f:
        rows=[r for r in csv.DictReader(f) if r['case'].startswith('reference-')]
    check(len(rows)==96, 'seeded count')
    exceptions=[]
    for r in rows:
        q,c=[[Fraction(r[k+u]) for u in 'wxyz'] for k in 'qc']
        cross=[q[i]*c[j]-q[j]*c[i] for i,j in [(1,2),(2,3),(3,1)]]
        eq=(int(r['n'])<3 or q[0]==0 or not any(cross))
        if eq and int(r['n'])==3:
            exceptions.append((r['index'], 'pure' if q[0]==0 else 'commuting'))
        check((abs(float(r['scalarOverestRatio'])-1.0)<1.e-10)==eq,('classification',r))
    check(exceptions==[('2','commuting'),('11','pure')],exceptions)
    print("Agreement exceptions at step 3 (zero-based sample IDs)", exceptions)
if __name__ == '__main__':
    third_step_test()
    print('PASS verify: symbolic derivation, 832-row cross-check, and step-3 exception classification verified')
