//! Proves and checks Dovetail aggregates of ML-DSA-87 signatures for the Cogita node.
//!
//! One request on stdin, all numbers little-endian:
//!   "CGD1", op (1 = prove, 2 = verify), u32 record count, then for each record:
//!   2,592-byte public key, u32 message length, message, and for prove the 4,627-byte signature.
//!   For verify, the records are followed by u32 proof length and the proof.
//! The count must be one Dovetail supports (a power of two from 256 to 65,536): the node pads.
//!
//! `cogita-dovetail --revision` prints the Dovetail git commit it is built from, which the node compares with
//! PARAMS.dovetail.versions before it uses the program.
//!
//! Exit codes: 0 = done (prove writes the proof to stdout; verify: the proof is valid),
//! 3 = verify: the proof is not valid for these records, 2 = bad request or prover failure (stderr says why).

use std::io::{Read, Write};
use std::process::ExitCode;

use dovetail::mldsa87::{prove, verify_with_setup, PublicRecord, Statement, VerifierSetup};

/// Must match the `rev` of dovetail in Cargo.toml (test/dovetail.test.ts checks both, and Cargo.lock).
const DOVETAIL_REVISION: &str = "fe0def4a40b4dd5c42de56b6b4d7df32be4491d1";

const PUBLIC_KEY_BYTES: usize = 2592;
const SIGNATURE_BYTES: usize = 4627;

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
    fn u32(&mut self) -> Result<usize, String> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
    }
}

enum Outcome {
    Proof(Vec<u8>),
    Valid,
    Invalid(String),
}

fn run(request: &[u8]) -> Result<Outcome, String> {
    let mut input = Input { bytes: request, at: 0 };
    if input.take(4)? != b"CGD1" {
        return Err("not a Cogita Dovetail request".into());
    }
    let op = input.take(1)?[0];
    if op != 1 && op != 2 {
        return Err(format!("unknown operation {op}"));
    }
    let count = input.u32()?;
    if count > 65_536 {
        return Err("too many records".into());
    }
    let mut records = Vec::with_capacity(count);
    let mut signatures = Vec::with_capacity(if op == 1 { count } else { 0 });
    for _ in 0..count {
        let public_key = input.take(PUBLIC_KEY_BYTES)?;
        let len = input.u32()?;
        let message = input.take(len)?;
        records.push(PublicRecord::new(public_key, message).map_err(|e| format!("record: {e:?}"))?);
        if op == 1 {
            signatures.push(input.take(SIGNATURE_BYTES)?);
        }
    }
    let proof = if op == 2 {
        let len = input.u32()?;
        Some(input.take(len)?)
    } else {
        None
    };
    if input.at != request.len() {
        return Err("bytes left over after the request".into());
    }
    let statement = Statement::new(records).map_err(|e| format!("statement: {e:?}"))?;
    match proof {
        None => prove(&statement, &signatures).map(Outcome::Proof).map_err(|e| format!("prove: {e:?}")),
        Some(proof) => {
            let setup = VerifierSetup::new(count).map_err(|e| format!("setup: {e:?}"))?;
            Ok(match verify_with_setup(&setup, &statement, proof) {
                Ok(_) => Outcome::Valid,
                Err(e) => Outcome::Invalid(format!("{e:?}")),
            })
        }
    }
}

fn main() -> ExitCode {
    if std::env::args().nth(1).as_deref() == Some("--revision") {
        println!("{DOVETAIL_REVISION}");
        return ExitCode::SUCCESS;
    }
    let mut request = Vec::new();
    if let Err(e) = std::io::stdin().read_to_end(&mut request) {
        eprintln!("cannot read the request: {e}");
        return ExitCode::from(2);
    }
    // The prover recurses deeply: give it a large stack of its own.
    let worker = std::thread::Builder::new().stack_size(256 << 20).spawn(move || run(&request));
    let result = match worker.map(std::thread::JoinHandle::join) {
        Ok(Ok(result)) => result,
        _ => Err("the prover stopped unexpectedly".into()),
    };
    match result {
        Ok(Outcome::Proof(proof)) => {
            if std::io::stdout().write_all(&proof).and_then(|()| std::io::stdout().flush()).is_err() {
                eprintln!("cannot write the proof");
                return ExitCode::from(2);
            }
            ExitCode::SUCCESS
        }
        Ok(Outcome::Valid) => ExitCode::SUCCESS,
        Ok(Outcome::Invalid(why)) => {
            eprintln!("invalid proof: {why}");
            ExitCode::from(3)
        }
        Err(why) => {
            eprintln!("{why}");
            ExitCode::from(2)
        }
    }
}
