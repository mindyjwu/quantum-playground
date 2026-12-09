package main

import (
	"crypto/des"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
)

// rsa.GenerateKey(rand.Reader, 1024) in a comment is not a finding.

var _ = des.BlockSize

func keys() (*rsa.PrivateKey, *ecdsa.PrivateKey) {
	r, _ := rsa.GenerateKey(rand.Reader, 3072)
	e, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	return r, e
}

func tlsConfig() *tls.Config {
	return &tls.Config{
		MinVersion:       tls.VersionTLS10,
		CurvePreferences: []tls.CurveID{tls.X25519MLKEM768},
	}
}
