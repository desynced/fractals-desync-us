"""Arithmetic checks for the Entry 04 guided investigation.

Investigation INV-04-002 (methodVersion 1.0.0), finding FINDING-04-002.
Run from the repository root:

    python3 -B work/investigations/entry-04/entry04_check.py
    python3 -B work/investigations/entry-04/entry04_check.py --svd

The default certificate uses only the Python standard library (exact
Q(sqrt(2)) sign tests). The optional --svd cross-check needs mpmath.
"""
from fractions import Fraction as F
from math import acos, degrees
import sys

class Q:
    """Exact a + b sqrt(2)."""
    def __init__(self,a=0,b=0):
        self.a,self.b=F(a),F(b)
    def __neg__(self):return Q(-self.a,-self.b)
    def __add__(self,o):
        if not isinstance(o,Q): o=Q(o)
        return Q(self.a+o.a,self.b+o.b)
    __radd__=__add__
    def __sub__(self,o):return self+(-o)
    def __rsub__(self,o):return (-self)+o
    def __mul__(self,o):
        if not isinstance(o,Q):o=Q(o)
        return Q(self.a*o.a+2*self.b*o.b,self.a*o.b+self.b*o.a)
    __rmul__=__mul__
    def __pow__(self,n):
        if n==0:return Q(1)
        if n==1:return self
        y=self**(n//2)
        return y*y*(self if n%2 else 1)
    def sign(self):
        a,b=self.a,self.b
        if a*b<0: t=a if a*a>2*b*b else b
        else:t=a+b
        return (t>0)-(t<0)

def require(p):
    if not p: raise ValueError("Certificate failed")
def tr(m):return list(zip(*m))
def dot(x,y):return sum(a*b for a,b in zip(x,y))
def prod(p,q):return [[dot(r,c) for c in tr(q)] for r in p]
def scale(x,p):return [[x*v for v in r] for r in p]
def power(p,n):
    k=[[Q(int(i==j)) for j in range(3)] for i in range(3)]
    for _ in range(n):k=prod(k,p)
    return k
def det(m):
    (a,b,c),(d,e,f),(g,h,i)=m
    return a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)

A=Q(1,1)
X=A**3-1
angles=[F(1,100),F(0),F(-1,80),F(-1,25)]
def matrices(t):
    # Nonorthonormal basis (1,U,V) with U.U=V.V=X, U.V=X*t.
    g=X*t
    H=[[Q(1),0,0],[0,X,g],[0,g,X]]
    L=[[-1,-X,-g],[1,-1,0],[0,0,-1]]
    K=[[-1,-g,-X],[0,-1,0],[1,0,-1]]
    return H,prod(K,L)

def certify():
    # The sharp orbit's two-step map has fourth power A^8 I on W.
    g=A**2-3*A
    M=prod([[-1,-g,-X],[0,-1,0],[1,0,-1]],[[-1,-X,-g],[1,-1,0],[0,0,-1]])
    P=power(M,4)
    for i in range(3):
        for j in range(3):require((P[i][j]-(A**8 if i==j else 0)).sign()==0)
    require((A**4-Q(17,12)).sign()==0)
    print("8-step exact stretch ratio = 17 + 12 sqrt(2)")
    # Dyadic case. Test whether 2^14 / ||J_28|| lies in a rational interval.
    N=power([[1,1,1],[-1,1,0],[-1,-1,1]],14)
    C=prod(tr(N),N)
    for end,s in [('12.30315119850028668090',1),('12.30315119850028668091',-1)]:
        T=[[(2**28 if i==j else 0)-C[i][j]*F(end)**2 for j in range(3)] for i in range(3)]
        require(T[0][0].sign()>0 and (T[0][0]*T[1][1]-T[0][1]**2).sign()>0)
        require(det(T).sign()==s)
    print("28-step ratio strictly between 12.30315119850028668090 and 12.30315119850028668091")
    # At n = 40, H on W is the true metric, not an identity matrix.
    # S = R_40/A^20 = A^40/||M^20||. On the fourth axis J_40 acts by 1.
    # S > 19/100 iff A^80 H - (19/100)^2 P^T H P is positive definite.
    # A strictly negative leading principal minor witnesses a negative eigenvalue.
    print("40-step secondary feature. Exact comparison with 0.19")
    for t,want in zip(angles,[False,True,False,True]):
        H,M=matrices(t)
        P=power(M,20)
        C=prod(prod(tr(P),H),P)
        T=[[A**80*H[i][j] - C[i][j]*F(19,100)**2 for j in range(3)] for i in range(3)]
        signs=[T[0][0].sign(),(T[0][0]*T[1][1]-T[0][1]**2).sign(),det(T).sign()]
        require(all(z>0 for z in signs) if want else -1 in signs)
        print('cos(theta) =',t,'angle ~ %.7f deg'%degrees(acos(float(t))),signs, 'above' if want else 'below')
    # Check the distinction between exact decimals and the binary64 inputs at sample 2.
    v=F(-.45)*F(.2)-F(-.15)*F(.6)
    require(v==F(-1,2**56) and F('-.45')*F('.2')==F('-.15')*F('.6'))
    print('Sample 02 signed minor on decimal grid = 0, on binary64 inputs =',v)
def svd():
    import mpmath as m
    m.mp.dps=115
    a=1+m.sqrt(2)
    def D(q):
        w,x,y,z=q
        return 2*m.matrix([[w,-x,-y,-z],[x,w,0,0],[y,0,w,0],[z,0,0,w]])
    def run(q,c,n):
        p=m.matrix(q)
        J=m.eye(4)
        d=m.mpf(1)
        for _ in range(n):
            L=D(p)
            J=L*J
            d*=2*m.norm(p)
            p=L*p/2+m.matrix(c)
        s=m.svd_r(J,compute_uv=False)
        return d/s[0]
    r=run([-.5,a/2,m.sqrt(3*a)/2,0],[(5*a-2)/4,a,0,0],8)
    require(abs(r-a**4)<m.mpf('1e-100'))
    print("8-step direct SVD",m.nstr(r,50))
    r=run([-.5,.5,0,0],[-.5,.5,.5,0],28)
    require(m.mpf('12.30315119850028668090')<r<m.mpf('12.30315119850028668091'))
    print("28-step direct SVD",m.nstr(r,50))
    print('Sample 02 binary64 inputs, recomputed at 115 digits, R3 - 1',m.nstr(run([.41,-.45,-.15,0],[-.2,.6,.2,0],3)-1,12))
    for t in angles:
        z=m.mpf(t.numerator)/t.denominator
        x=a**3-1
        u=m.sqrt(x*(1+z)/2)
        v=m.sqrt(x*(1-z)/2)
        r=run([-.5,u/2,v/2,0],[(x-3)/4,u,0,0],40)/a**20
        print('cos(theta)',t,'normalized score',m.nstr(r,22))
if __name__=='__main__':
    certify()
    if '--svd' in sys.argv:
        svd()
    print('PASS entry04_check: exact certificate verified')
