package br.com.abbac.sgc.marketing.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Upload seguro de imagens PNG / JPG / WEBP para Bases de Post e Biblioteca de Elementos.
 * Valida obrigatoriamente os Magic Bytes (assinatura binária real do arquivo), gera nome UUID
 * aleatório e entrega com cabeçalho X-Content-Type-Options: nosniff (Regra 12 do SGC).
 */
@RestController
@RequestMapping("/api/v1/marketing/uploads")
public class MarketingUploadController {

    private static final long MAX_BYTES = 15L * 1024L * 1024L;
    private static final Pattern SAFE_FILENAME = Pattern.compile("^[a-f0-9-]{36}\\.(png|jpg|webp)$");

    private final Path uploadDir;

    public MarketingUploadController(@Value("${app.marketing.upload-dir:./uploads/marketing}") String dir) {
        this.uploadDir = Paths.get(dir).toAbsolutePath().normalize();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadImage(
            @RequestParam("file") MultipartFile file,
            HttpServletRequest request
    ) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Selecione uma imagem PNG, JPG ou WEBP para enviar.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new IllegalArgumentException("A imagem ultrapassa o limite máximo de 15 MB.");
        }

        byte[] bytes = file.getBytes();
        DetectedImage detected = detectByMagicBytes(bytes);
        if (detected == null) {
            throw new IllegalArgumentException(
                    "Arquivo inválido! Envie apenas imagens reais no formato PNG, JPG ou WEBP."
            );
        }

        Integer width = null;
        Integer height = null;
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
            if (img != null) {
                width = img.getWidth();
                height = img.getHeight();
            }
        } catch (Exception ignored) {
            // WEBP pode não ter codec nativo em ImageIO; frontend ainda mede dimensão real
        }

        Files.createDirectories(uploadDir);
        String storedName = UUID.randomUUID() + "." + detected.extension();
        Path target = uploadDir.resolve(storedName).normalize();
        if (!target.startsWith(uploadDir)) {
            throw new IllegalArgumentException("Caminho de arquivo inválido.");
        }
        Files.write(target, bytes);

        String baseUrl = request.getScheme() + "://" + request.getServerName()
                + ((request.getServerPort() == 80 || request.getServerPort() == 443)
                ? "" : ":" + request.getServerPort());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("filename", storedName);
        response.put("url", baseUrl + "/api/v1/marketing/uploads/" + storedName);
        response.put("mimeType", detected.mimeType());
        response.put("sizeBytes", bytes.length);
        response.put("sha256", sha256Hex(bytes));
        response.put("width", width);
        response.put("height", height);
        return response;
    }

    @GetMapping("/{filename}")
    public ResponseEntity<Resource> serveImage(@PathVariable String filename) throws IOException {
        if (!SAFE_FILENAME.matcher(filename).matches()) {
            throw new NoSuchElementException("Imagem não encontrada.");
        }
        Path target = uploadDir.resolve(filename).normalize();
        if (!target.startsWith(uploadDir) || !Files.exists(target)) {
            throw new NoSuchElementException("Imagem não encontrada.");
        }

        String mime = filename.endsWith(".png")
                ? MediaType.IMAGE_PNG_VALUE
                : (filename.endsWith(".jpg") ? MediaType.IMAGE_JPEG_VALUE : "image/webp");

        Resource resource = new UrlResource(target.toUri());
        return ResponseEntity.ok()
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + filename + "\"")
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic())
                .contentType(MediaType.parseMediaType(mime))
                .body(resource);
    }

    private DetectedImage detectByMagicBytes(byte[] b) {
        if (b.length < 12) return null;
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if ((b[0] & 0xFF) == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47
                && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) {
            return new DetectedImage("png", MediaType.IMAGE_PNG_VALUE);
        }
        // JPEG: FF D8 FF
        if ((b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return new DetectedImage("jpg", MediaType.IMAGE_JPEG_VALUE);
        }
        // WEBP: RIFF....WEBP
        if (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            return new DetectedImage("webp", "image/webp");
        }
        return null;
    }

    private String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private record DetectedImage(String extension, String mimeType) {
    }
}
