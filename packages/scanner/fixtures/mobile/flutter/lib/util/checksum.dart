// Our own tiny checksum helpers; not package:crypto.
class _Sha1 {
  String convert(List<int> data) => data.fold<int>(0, (a, b) => a ^ b).toString();
}

final sha1 = _Sha1();
String quickId(List<int> data) => sha1.convert(data);
