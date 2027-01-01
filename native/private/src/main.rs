//! Private transfers for Cogita (PARAMS.privacy): fixed-amount pools with Plonky3 STARK proofs.
//!
//! A deposit adds a commitment C = H(ns ‖ s ‖ 2) to a pool's Merkle tree (depth 20). A withdrawal shows, without saying
//! which deposit it is, that its prover knows (ns, s) for some leaf of the tree with root R, and that its nullifier is
//! N = H(ns ‖ 1 ‖ 0…0). The chain accepts each nullifier once. H is Poseidon2 over KoalaBear, width 16, the first 8 outputs.
//! The public values are R, N and a binding B (a hash of the pool, recipient and fee, made by the node): the proof is
//! valid only for them, so nobody can redirect a withdrawal.
//!
//! The circuit is one AIR, one Poseidon2 permutation a row, 256 rows, and no lookups (Plonky3's zero-knowledge mode does
//! not hide lookup terms yet). Zero knowledge comes from HidingFriPcs and a hiding Merkle commitment with salts.
//!
//! One request on stdin, numbers little-endian u32, field elements canonical (below the KoalaBear prime):
//!   "CGP1", op, then:
//!   1 commit   ns[8] s[7]                                    -> C[8] N[8]
//!   2 root     n, leaves[n][8]                               -> R[8]
//!   3 prove    ns[8] s[7] index n leaves[n][8] B[8] seed[64 bytes] -> R[8] N[8] proof
//!   4 verify   R[8] N[8] B[8] len proof                      -> exit 0 valid, 3 not valid
//!   5 selftest                                               -> exit 0 if the circuit's Poseidon2 matches the native one
//!   "--revision" as the only argument prints the Plonky3 commit.
//! Exit 2: bad request, with the reason on stderr.

#![allow(deprecated, reason = "p3-poseidon2-air is marked for removal in a later Plonky3; it is the AIR at this commit")]

use std::borrow::Borrow;
use std::io::{Read, Write};
use std::process::ExitCode;

use p3_air::{Air, AirBuilder, BaseAir, WindowAccess};
use p3_challenger::{HashChallenger, SerializingChallenger32};
use p3_commit::ExtensionMmcs;
use p3_field::extension::BinomialExtensionField;
use p3_field::{PrimeCharacteristicRing, PrimeField32};
use p3_fri::{FriParameters, HidingFriPcs};
use p3_keccak::{Keccak256Hash, KeccakF};
use p3_koala_bear::{
    default_koalabear_poseidon2_16, GenericPoseidon2LinearLayersKoalaBear, KoalaBear, KOALABEAR_POSEIDON2_HALF_FULL_ROUNDS,
    KOALABEAR_POSEIDON2_PARTIAL_ROUNDS_16, KOALABEAR_POSEIDON2_RC_16_EXTERNAL_FINAL, KOALABEAR_POSEIDON2_RC_16_EXTERNAL_INITIAL,
    KOALABEAR_POSEIDON2_RC_16_INTERNAL,
};
use p3_matrix::dense::RowMajorMatrix;
use p3_matrix::Matrix;
use p3_merkle_tree::MerkleTreeHidingMmcs;
use p3_poseidon2_air::{generate_trace_rows, num_cols, Poseidon2Air, Poseidon2Cols, RoundConstants};
use p3_symmetric::{CompressionFunctionFromHasher, PaddingFreeSponge, Permutation, SerializingHasher};
use p3_uni_stark::{prove, verify, Proof, StarkConfig, SubAirBuilder};
use rand::rngs::StdRng;
use rand::SeedableRng;

const PLONKY3_REVISION: &str = "0d803737b681774186cd283b1fd2d8e493655c82";

type F = KoalaBear;
type Challenge = BinomialExtensionField<F, 4>;
const W: usize = 16;
const SBOX_DEGREE: u64 = 3;
const SBOX_REGISTERS: usize = 0;
const HF: usize = KOALABEAR_POSEIDON2_HALF_FULL_ROUNDS;
const PR: usize = KOALABEAR_POSEIDON2_PARTIAL_ROUNDS_16;
type LL = GenericPoseidon2LinearLayersKoalaBear;
type P2Air = Poseidon2Air<F, LL, W, SBOX_DEGREE, SBOX_REGISTERS, HF, PR>;
type P2Cols<T> = Poseidon2Cols<T, W, SBOX_DEGREE, SBOX_REGISTERS, HF, PR>;

/// Tree depth: a pool holds up to 2^20 deposits.
const DEPTH: usize = 20;
/// Rows: the path needs 22, but the hiding commitment needs a trace tall enough to mask what the queries open
/// (Plonky3 refuses a shorter one: 2 × (4 × 2 points + 100 queries) = 216 values).
const ROWS: usize = 256;
const P: usize = num_cols::<W, SBOX_DEGREE, SBOX_REGISTERS, HF, PR>();
const BIT: usize = P;
const SIB: usize = P + 1;
const CUR: usize = P + 9;
const WIDTH: usize = P + 17;
const NULLIFIER_TAG: u32 = 1;
const LEAF_TAG: u32 = 2;
/// Row kinds: 0 the nullifier, 1 the leaf, 2..=21 the path up the tree, the rest padding.
const FIRST_MERKLE: usize = 2;
const LAST_MERKLE: usize = FIRST_MERKLE + DEPTH - 1;

type Digest = [F; 8];

fn constants() -> RoundConstants<F, W, HF, PR> {
    RoundConstants::new(KOALABEAR_POSEIDON2_RC_16_EXTERNAL_INITIAL, KOALABEAR_POSEIDON2_RC_16_INTERNAL, KOALABEAR_POSEIDON2_RC_16_EXTERNAL_FINAL)
}

fn permute(state: [F; W]) -> [F; W] {
    default_koalabear_poseidon2_16().permute(state)
}

fn first8(s: [F; W]) -> Digest {
    core::array::from_fn(|i| s[i])
}

fn concat(a: &[F], b: &[F]) -> [F; W] {
    let mut s = [F::ZERO; W];
    s[..a.len()].copy_from_slice(a);
    s[a.len()..a.len() + b.len()].copy_from_slice(b);
    s
}

fn nullifier_input(ns: &Digest) -> [F; W] {
    let mut tail = [F::ZERO; 8];
    tail[0] = F::from_u32(NULLIFIER_TAG);
    concat(ns, &tail)
}

fn leaf_input(ns: &Digest, s: &[F; 7]) -> [F; W] {
    let mut tail = [F::ZERO; 8];
    tail[..7].copy_from_slice(s);
    tail[7] = F::from_u32(LEAF_TAG);
    concat(ns, &tail)
}

fn node(l: &Digest, r: &Digest) -> Digest {
    first8(permute(concat(l, r)))
}

/// Every level of the tree over `leaves` (empty leaves are zero), leaves first, the root's level last.
fn levels(leaves: &[Digest]) -> Vec<Vec<Digest>> {
    let mut zero = [F::ZERO; 8];
    let mut out = vec![leaves.to_vec()];
    for _ in 0..DEPTH {
        let l = out.last().unwrap();
        let next: Vec<Digest> = (0..l.len().div_ceil(2)).map(|i| node(&l[2 * i], l.get(2 * i + 1).unwrap_or(&zero))).collect();
        zero = node(&zero, &zero);
        out.push(if next.is_empty() { vec![zero] } else { next });
    }
    out
}

fn zeros() -> Vec<Digest> {
    let mut z = vec![[F::ZERO; 8]];
    for i in 0..DEPTH {
        z.push(node(&z[i], &z[i]));
    }
    z
}

fn root_of(leaves: &[Digest]) -> Digest {
    if leaves.is_empty() {
        return zeros()[DEPTH];
    }
    levels(leaves)[DEPTH][0]
}

// ---------- the circuit ----------

#[derive(Clone)]
struct WithdrawAir {
    p2: P2Air,
    periodic: Vec<Vec<F>>,
}

fn selector(rows: impl Fn(usize) -> bool) -> Vec<F> {
    (0..ROWS).map(|r| if rows(r) { F::ONE } else { F::ZERO }).collect()
}

impl WithdrawAir {
    fn new() -> Self {
        let periodic = vec![
            selector(|r| r == 0),                                    // 0: nullifier row
            selector(|r| r == 1),                                    // 1: leaf row
            selector(|r| (FIRST_MERKLE..=LAST_MERKLE).contains(&r)), // 2: path rows
            selector(|r| (FIRST_MERKLE..LAST_MERKLE).contains(&r)),  // 3: path rows that feed the next
            selector(|r| r == LAST_MERKLE),                          // 4: the root row
        ];
        Self { p2: P2Air::new(constants()), periodic }
    }
}

impl BaseAir<F> for WithdrawAir {
    fn width(&self) -> usize {
        WIDTH
    }
    fn num_public_values(&self) -> usize {
        24
    }
    fn num_periodic_columns(&self) -> usize {
        self.periodic.len()
    }
    fn periodic_columns(&self) -> std::borrow::Cow<'_, [Vec<F>]> {
        std::borrow::Cow::Borrowed(&self.periodic)
    }
    fn max_constraint_degree(&self) -> Option<usize> {
        Some(3)
    }
}

impl<AB: AirBuilder<F = F>> Air<AB> for WithdrawAir {
    fn eval(&self, builder: &mut AB) {
        // A valid Poseidon2 permutation on every row.
        {
            let mut sub = SubAirBuilder::<AB, P2Air, AB::Var>::new(builder, 0..P);
            self.p2.eval(&mut sub);
        }
        let main = builder.main();
        let local: Vec<AB::Expr> = main.current_slice().iter().map(|&v| v.into()).collect();
        let next: Vec<AB::Expr> = main.next_slice().iter().map(|&v| v.into()).collect();
        let local_vars: Vec<AB::Var> = main.current_slice().to_vec();
        let perm: &P2Cols<AB::Var> = local_vars[..P].borrow();
        let inputs: Vec<AB::Expr> = perm.inputs.iter().map(|&v| v.into()).collect();
        let out: Vec<AB::Expr> = perm.ending_full_rounds[HF - 1].post[..8].iter().map(|&v| v.into()).collect();
        let next_vars: Vec<AB::Var> = main.next_slice().to_vec();
        let next_perm: &P2Cols<AB::Var> = next_vars[..P].borrow();
        let next_inputs: Vec<AB::Expr> = next_perm.inputs.iter().map(|&v| v.into()).collect();
        let pv: Vec<AB::Expr> = builder.public_values().iter().map(|&v| v.into()).collect();
        let sel: Vec<AB::Expr> = builder.periodic_values().iter().map(|&v| v.into()).collect();
        let (root, nullifier) = (&pv[0..8], &pv[8..16]);

        // Nullifier row: H(ns ‖ 1 ‖ 0…0) is the public nullifier; the next row hashes the same ns.
        builder.when(sel[0].clone()).assert_eq(inputs[8].clone(), AB::Expr::from(F::from_u32(NULLIFIER_TAG)));
        for j in 9..W {
            builder.when(sel[0].clone()).assert_zero(inputs[j].clone());
        }
        for j in 0..8 {
            builder.when(sel[0].clone()).assert_eq(out[j].clone(), nullifier[j].clone());
            builder.when(sel[0].clone()).assert_eq(next_inputs[j].clone(), inputs[j].clone());
        }
        // Leaf row: H(ns ‖ s ‖ 2) is the leaf, where the path starts.
        builder.when(sel[1].clone()).assert_eq(inputs[15].clone(), AB::Expr::from(F::from_u32(LEAF_TAG)));
        for j in 0..8 {
            builder.when(sel[1].clone()).assert_eq(next[CUR + j].clone(), out[j].clone());
        }
        // Path rows: hash (cur, sib) in the order the bit says; each output is the next row's cur; the last one is the root.
        let bit = local[BIT].clone();
        builder.when(sel[2].clone()).assert_bool(bit.clone());
        for j in 0..8 {
            let cur = local[CUR + j].clone();
            let sib = local[SIB + j].clone();
            builder.when(sel[2].clone()).assert_eq(inputs[j].clone(), cur.clone() + bit.clone() * (sib.clone() - cur.clone()));
            builder.when(sel[2].clone()).assert_eq(inputs[8 + j].clone(), sib.clone() + bit.clone() * (cur - sib));
            builder.when(sel[3].clone()).assert_eq(next[CUR + j].clone(), out[j].clone());
            builder.when(sel[4].clone()).assert_eq(out[j].clone(), root[j].clone());
        }
    }
}

fn trace(ns: &Digest, s: &[F; 7], index: usize, lv: &[Vec<Digest>]) -> RowMajorMatrix<F> {
    let mut inputs = vec![nullifier_input(ns), leaf_input(ns, s)];
    let mut extra = vec![[F::ZERO; 17]; ROWS];
    let zs = zeros();
    let mut cur = first8(permute(leaf_input(ns, s)));
    let mut idx = index;
    for d in 0..DEPTH {
        let sib = lv[d].get(idx ^ 1).copied().unwrap_or(zs[d]);
        let bit = idx & 1;
        let row = FIRST_MERKLE + d;
        extra[row][0] = F::from_u32(bit as u32);
        extra[row][1..9].copy_from_slice(&sib);
        extra[row][9..17].copy_from_slice(&cur);
        inputs.push(if bit == 1 { concat(&sib, &cur) } else { concat(&cur, &sib) });
        cur = if bit == 1 { node(&sib, &cur) } else { node(&cur, &sib) };
        idx >>= 1;
    }
    while inputs.len() < ROWS {
        inputs.push([F::ZERO; W]);
    }
    let p2 = generate_trace_rows::<F, LL, W, SBOX_DEGREE, SBOX_REGISTERS, HF, PR>(inputs, &constants(), 0);
    let mut values = Vec::with_capacity(ROWS * WIDTH);
    for r in 0..ROWS {
        values.extend(p2.row_slice(r).unwrap().iter().copied());
        values.extend(extra[r]);
    }
    RowMajorMatrix::new(values, WIDTH)
}

// ---------- the proof system: uni-STARK, hiding FRI over KoalaBear, Keccak commitments ----------

type ByteHash = Keccak256Hash;
type U64Hash = PaddingFreeSponge<KeccakF, 25, 17, 4>;
type FieldHash = SerializingHasher<U64Hash>;
type MyCompress = CompressionFunctionFromHasher<U64Hash, 2, 4>;
type ValMmcs = MerkleTreeHidingMmcs<[F; p3_keccak::VECTOR_LEN], [u64; p3_keccak::VECTOR_LEN], FieldHash, MyCompress, StdRng, 2, 4, 4>;
type ChallengeMmcs = ExtensionMmcs<F, Challenge, ValMmcs>;
type Challenger = SerializingChallenger32<F, HashChallenger<u8, ByteHash, 32>>;
type Dft = p3_dft::Radix2DitParallel<F>;
type Pcs = HidingFriPcs<F, Dft, ValMmcs, ChallengeMmcs, StdRng>;
type Config = StarkConfig<Pcs, Challenge, Challenger>;

/// The salts come from `seed`: the node passes fresh random bytes for every proof. A verifier needs none.
fn config(seed: [u8; 64]) -> Config {
    let u64_hash = U64Hash::new(KeccakF {});
    let val_mmcs = ValMmcs::new(FieldHash::new(u64_hash), MyCompress::new(u64_hash), 0, StdRng::from_seed(seed[..32].try_into().unwrap()));
    let challenge_mmcs = ChallengeMmcs::new(val_mmcs.clone());
    let fri = FriParameters::new_benchmark_zk(challenge_mmcs);
    let pcs = Pcs::new(Dft::default(), val_mmcs, fri, 4, StdRng::from_seed(seed[32..].try_into().unwrap()));
    Config::new(pcs, Challenger::from_hasher(vec![], ByteHash {}))
}

// ---------- requests ----------

struct Input<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Input<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let end = self.at.checked_add(n).filter(|&e| e <= self.bytes.len()).ok_or("request ends too soon")?;
        let out = &self.bytes[self.at..end];
        self.at = end;
        Ok(out)
    }
    fn u32(&mut self) -> Result<u32, String> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn felt(&mut self) -> Result<F, String> {
        let x = self.u32()?;
        if x >= F::ORDER_U32 {
            return Err("a field element is not canonical".into());
        }
        Ok(F::from_u32(x))
    }
    fn digest(&mut self) -> Result<Digest, String> {
        let mut d = [F::ZERO; 8];
        for x in &mut d {
            *x = self.felt()?;
        }
        Ok(d)
    }
    fn secret(&mut self) -> Result<[F; 7], String> {
        let mut d = [F::ZERO; 7];
        for x in &mut d {
            *x = self.felt()?;
        }
        Ok(d)
    }
    fn leaves(&mut self) -> Result<Vec<Digest>, String> {
        let n = self.u32()? as usize;
        if n > 1 << DEPTH {
            return Err("more leaves than the tree holds".into());
        }
        (0..n).map(|_| self.digest()).collect()
    }
    fn done(&self) -> Result<(), String> {
        if self.at == self.bytes.len() { Ok(()) } else { Err("bytes left over after the request".into()) }
    }
}

fn put(out: &mut Vec<u8>, d: &[F]) {
    for x in d {
        out.extend(x.as_canonical_u32().to_le_bytes());
    }
}

enum Outcome {
    Bytes(Vec<u8>),
    Invalid(String),
}

fn run(request: &[u8]) -> Result<Outcome, String> {
    let mut input = Input { bytes: request, at: 0 };
    if input.take(4)? != b"CGP1" {
        return Err("not a Cogita private-pool request".into());
    }
    let op = input.take(1)?[0];
    let mut out = Vec::new();
    match op {
        1 => {
            let ns = input.digest()?;
            let s = input.secret()?;
            input.done()?;
            put(&mut out, &first8(permute(leaf_input(&ns, &s))));
            put(&mut out, &first8(permute(nullifier_input(&ns))));
        }
        2 => {
            let leaves = input.leaves()?;
            input.done()?;
            put(&mut out, &root_of(&leaves));
        }
        3 => {
            let ns = input.digest()?;
            let s = input.secret()?;
            let index = input.u32()? as usize;
            let leaves = input.leaves()?;
            let bind = input.digest()?;
            let seed: [u8; 64] = input.take(64)?.try_into().unwrap();
            input.done()?;
            let leaf = first8(permute(leaf_input(&ns, &s)));
            if leaves.get(index) != Some(&leaf) {
                return Err("the secret is not the deposit at that index".into());
            }
            let lv = levels(&leaves);
            let root = lv[DEPTH][0];
            let nullifier = first8(permute(nullifier_input(&ns)));
            let public: Vec<F> = root.iter().chain(&nullifier).chain(&bind).copied().collect();
            let proof = prove(&config(seed), &WithdrawAir::new(), trace(&ns, &s, index, &lv), &public).map_err(|e| format!("prove: {e:?}"))?;
            put(&mut out, &root);
            put(&mut out, &nullifier);
            out.extend(postcard::to_allocvec(&proof).map_err(|e| format!("encode: {e:?}"))?);
        }
        4 => {
            let root = input.digest()?;
            let nullifier = input.digest()?;
            let bind = input.digest()?;
            let len = input.u32()? as usize;
            if len > 1 << 20 {
                return Err("proof too large".into());
            }
            let bytes = input.take(len)?;
            input.done()?;
            let proof: Proof<Config> = match postcard::from_bytes(bytes) {
                Ok(p) => p,
                Err(e) => return Ok(Outcome::Invalid(format!("decode: {e:?}"))),
            };
            let public: Vec<F> = root.iter().chain(&nullifier).chain(&bind).copied().collect();
            if let Err(e) = verify(&config([0; 64]), &WithdrawAir::new(), &proof, &public) {
                return Ok(Outcome::Invalid(format!("{e:?}")));
            }
        }
        5 => {
            input.done()?;
            // The circuit's Poseidon2 must be the one the tree is hashed with.
            let x: [F; W] = core::array::from_fn(|i| F::from_u32(i as u32 * 7 + 1));
            let t = generate_trace_rows::<F, LL, W, SBOX_DEGREE, SBOX_REGISTERS, HF, PR>(vec![x; 1], &constants(), 0);
            let row = t.row_slice(0).unwrap().to_vec();
            let cols: &P2Cols<F> = row[..P].borrow();
            if cols.ending_full_rounds[HF - 1].post != permute(x) {
                return Err("the circuit's Poseidon2 is not the native one".into());
            }
        }
        _ => return Err(format!("unknown operation {op}")),
    }
    Ok(Outcome::Bytes(out))
}

fn main() -> ExitCode {
    if std::env::args().nth(1).as_deref() == Some("--revision") {
        println!("{PLONKY3_REVISION}");
        return ExitCode::SUCCESS;
    }
    let mut request = Vec::new();
    if let Err(e) = std::io::stdin().read_to_end(&mut request) {
        eprintln!("cannot read the request: {e}");
        return ExitCode::from(2);
    }
    let worker = std::thread::Builder::new().stack_size(64 << 20).spawn(move || run(&request));
    match worker.map(std::thread::JoinHandle::join) {
        Ok(Ok(Ok(Outcome::Bytes(b)))) => {
            if std::io::stdout().write_all(&b).and_then(|()| std::io::stdout().flush()).is_err() {
                return ExitCode::from(2);
            }
            ExitCode::SUCCESS
        }
        Ok(Ok(Ok(Outcome::Invalid(why)))) => {
            eprintln!("invalid proof: {why}");
            ExitCode::from(3)
        }
        Ok(Ok(Err(why))) => {
            eprintln!("{why}");
            ExitCode::from(2)
        }
        _ => {
            eprintln!("the program stopped unexpectedly");
            ExitCode::from(2)
        }
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    fn felts(seed: u32, n: usize) -> Vec<F> {
        (0..n as u32).map(|i| F::from_u32((seed.wrapping_mul(2654435761).wrapping_add(i * 40503)) % F::ORDER_U32)).collect()
    }
    fn note(seed: u32) -> (Digest, [F; 7]) {
        (felts(seed, 8).try_into().unwrap(), felts(seed + 1000, 7).try_into().unwrap())
    }
    fn public(root: &Digest, nullifier: &Digest, bind: &Digest) -> Vec<F> {
        root.iter().chain(nullifier).chain(bind).copied().collect()
    }
    fn tree() -> (Vec<(Digest, [F; 7])>, Vec<Digest>) {
        let notes: Vec<_> = (0..9).map(note).collect();
        let leaves = notes.iter().map(|(ns, s)| first8(permute(leaf_input(ns, s)))).collect();
        (notes, leaves)
    }
    /// A proof of `t` for these public values: release builds prove without checking, so the verifier must catch it.
    fn accepted(t: RowMajorMatrix<F>, pv: &[F]) -> bool {
        match prove(&config([7; 64]), &WithdrawAir::new(), t, pv) {
            Ok(p) => verify(&config([0; 64]), &WithdrawAir::new(), &p, pv).is_ok(),
            Err(_) => false,
        }
    }

    #[test]
    fn honest_withdrawal_verifies() {
        let (notes, leaves) = tree();
        let lv = levels(&leaves);
        let (ns, s) = notes[5];
        let pv = public(&lv[DEPTH][0], &first8(permute(nullifier_input(&ns))), &[F::ONE; 8]);
        assert!(accepted(trace(&ns, &s, 5, &lv), &pv));
    }

    #[test]
    fn a_note_not_in_the_tree_cannot_withdraw() {
        let (_, leaves) = tree();
        let lv = levels(&leaves);
        let (ns, s) = note(77); // never deposited
        let pv = public(&lv[DEPTH][0], &first8(permute(nullifier_input(&ns))), &[F::ONE; 8]);
        assert!(!accepted(trace(&ns, &s, 5, &lv), &pv));
    }

    #[test]
    fn the_nullifier_must_belong_to_the_note() {
        let (notes, leaves) = tree();
        let lv = levels(&leaves);
        let (ns, s) = notes[5];
        let other = first8(permute(nullifier_input(&notes[6].0)));
        assert!(!accepted(trace(&ns, &s, 5, &lv), &public(&lv[DEPTH][0], &other, &[F::ONE; 8])));
    }

    #[test]
    fn a_broken_link_in_the_path_is_caught() {
        let (notes, leaves) = tree();
        let lv = levels(&leaves);
        let (ns, s) = notes[5];
        let pv = public(&lv[DEPTH][0], &first8(permute(nullifier_input(&ns))), &[F::ONE; 8]);
        let mut t = trace(&ns, &s, 5, &lv);
        t.values[(FIRST_MERKLE + 3) * WIDTH + CUR] += F::ONE;
        assert!(!accepted(t, &pv));
    }
}
