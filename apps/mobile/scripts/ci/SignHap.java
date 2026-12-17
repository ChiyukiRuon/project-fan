import com.ohos.hapsigntool.HapSignTool;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;

// 在同一进程中调用 SDK，避免密码出现在命令行参数中。
class SignHap {
    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isEmpty()) throw new IllegalArgumentException("缺少 " + name);
        return value;
    }

    private static Path decode(Path file, String name) throws Exception {
        return Files.write(file, Base64.getDecoder().decode(required(name).strip()));
    }

    public static void main(String[] args) throws Exception {
        Path work = Files.createTempDirectory(Path.of(required("RUNNER_TEMP")), "hap-sign-");
        Path store = work.resolve("debug.p12");
        try {
            decode(store, "HARMONY_P12_BASE64");
            Path cert = decode(work.resolve("debug.cer"), "HARMONY_CER_BASE64");
            Path profile = decode(work.resolve("debug.p7b"), "HARMONY_PROFILE_BASE64");
            String password = required("HARMONY_STORE_PASSWORD");
            String keyPassword = System.getenv("HARMONY_KEY_PASSWORD");
            if (keyPassword == null || keyPassword.isEmpty()) keyPassword = password;
            if (!HapSignTool.processCmd(new String[] {
                "sign-app", "-mode", "localSign", "-signAlg", "SHA256withECDSA",
                "-keyAlias", required("HARMONY_KEY_ALIAS"), "-keyPwd", keyPassword,
                "-keystoreFile", store.toString(), "-keystorePwd", password,
                "-appCertFile", cert.toString(), "-profileFile", profile.toString(),
                "-compatibleVersion", "12", "-inFile", args[0], "-outFile", args[1]
            })) throw new IllegalStateException("HAP 签名失败");

            Path embedded = work.resolve("embedded.p7b");
            if (!HapSignTool.processCmd(new String[] {
                "verify-app", "-inFile", args[1], "-outCertChain", work.resolve("chain.cer").toString(),
                "-outProfile", embedded.toString()
            }) || Files.mismatch(profile, embedded) != -1) {
                throw new IllegalStateException("HAP 验签失败或 Profile 不匹配");
            }
        } finally {
            Files.deleteIfExists(store);
        }
    }
}
