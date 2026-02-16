import React, { useState, useEffect, useRef } from 'react';
import { 
  StyleSheet, 
  Text, 
  View, 
  TouchableOpacity, 
  Image, 
  Dimensions,
  ScrollView,
  Modal,
  Animated,
  Easing
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';

const { width, height } = Dimensions.get('window');

//const HUGGING_FACE_TOKEN = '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';
const THEME_COLOR = '#FF0033'; 

const CATEGORIAS = [
  { id: 'animales', label: 'ANIMALES', items: [{ nombre: 'Perro', palabras: ['dog'] }, { nombre: 'Gato', palabras: ['cat'] }] },
  { id: 'urban', label: 'URBANO', items: [{ nombre: 'Fuente', palabras: ['fountain'] }, { nombre: 'Estatua', palabras: ['statue'] }, { nombre: 'Banco', palabras: ['bench'] }] },
  { id: 'naturaleza', label: 'NATURALEZA', items: [{ nombre: 'Arbol', palabras: ['tree'] }, { nombre: 'Flor', palabras: ['flower'] }] },
  { id: 'transporte', label: 'TRANSPORTE', items: [{ nombre: 'Bicicleta', palabras: ['bicycle'] }, { nombre: 'Auto', palabras: ['car'] }] },
  { id: 'arquitectura', label: 'EDIFICIOS', items: [{ nombre: 'Iglesia', palabras: ['church'] }, { nombre: 'Reloj', palabras: ['clock'] }] }
];

const DiceIcon = ({ color }) => (
  <View style={[styles.diceIcon, { borderColor: color }]}>
    <View style={styles.diceRow}>
      <View style={[styles.diceDot, { backgroundColor: color }]} />
      <View style={[styles.diceDot, { backgroundColor: color }]} />
    </View>
    <View style={[styles.diceDot, { backgroundColor: color, alignSelf: 'center' }]} />
    <View style={styles.diceRow}>
      <View style={[styles.diceDot, { backgroundColor: color }]} />
      <View style={[styles.diceDot, { backgroundColor: color }]} />
    </View>
  </View>
);

export default function App() {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);
  const [coleccion, setColeccion] = useState([]);
  const [puntos, setPuntos] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(true); 
  const [categoriaActual, setCategoriaActual] = useState(null);
  const [isCooldown, setIsCooldown] = useState(false);

  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-150)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current; 
  const luckScale = useRef(new Animated.Value(1)).current;
  const [statusMessage, setStatusMessage] = useState({ title: '', body: '', type: 'info' });

  useEffect(() => {
    Animated.sequence([
      Animated.timing(fadeAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
      Animated.delay(1000),
      Animated.timing(fadeAnim, { toValue: 0, duration: 800, useNativeDriver: true })
    ]).start(() => setIsLoading(false));

    (async () => {
      const savedCol = await AsyncStorage.getItem('coleccion');
      const savedPts = await AsyncStorage.getItem('puntos');
      if (savedCol) setColeccion(JSON.parse(savedCol));
      if (savedPts) setPuntos(parseInt(savedPts) || 0);
    })();
  }, []);

  useEffect(() => {
    if (isAnalyzing) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(scanLineAnim, { toValue: width * 0.7, duration: 1000, useNativeDriver: true }),
          Animated.timing(scanLineAnim, { toValue: 0, duration: 1000, useNativeDriver: true })
        ])
      ).start();
    } else {
      scanLineAnim.setValue(0);
    }
  }, [isAnalyzing]);

  const tirarSuerte = () => {
    // BLOQUEO: No se puede tirar si ya hay cooldown O si se está analizando
    if (isCooldown || isAnalyzing) return;
    
    setIsCooldown(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    let iteraciones = 0;
    const maxIteraciones = 12;
    const intervalo = setInterval(() => {
      const tempIndex = Math.floor(Math.random() * CATEGORIAS.length);
      setCategoriaActual(CATEGORIAS[tempIndex]);
      Haptics.selectionAsync();
      iteraciones++;

      if (iteraciones >= maxIteraciones) {
        clearInterval(intervalo);
        const finalIndex = Math.floor(Math.random() * CATEGORIAS.length);
        setCategoriaActual(CATEGORIAS[finalIndex]);
        
        Animated.sequence([
          Animated.timing(luckScale, { toValue: 1.2, duration: 100, useNativeDriver: true }),
          Animated.spring(luckScale, { toValue: 1, friction: 4, useNativeDriver: true })
        ]).start();

        showNotification("OBJETIVO ASIGNADO", `BUSCA: ${CATEGORIAS[finalIndex].label}`, "success");
        setTimeout(() => setIsCooldown(false), 2000);
      }
    }, 80);
  };

  const capturePhoto = async () => {
    // BLOQUEO: No se puede capturar si se está analizando O si el dado está girando
    if (!cameraRef.current || isAnalyzing || isCooldown) return;
    
    if (!categoriaActual) {
      showNotification("SISTEMA BLOQUEADO", "SORTEA UNA CATEGORÍA PRIMERO", "info");
      return;
    }

    setIsAnalyzing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    showNotification("ANALIZANDO", "PROCESANDO IMAGEN...", "info");
    
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.5, base64: true });
      const result = await analizarImagen(photo.base64);

      if (result.encontrado) {
        saveTreasure(result.nombre, photo.uri, result.score);
        setCategoriaActual(null); 
      } else {
        showNotification("FALLO", `NO SE DETECTÓ ${categoriaActual.label}`, "info");
      }
    } catch (e) {
      showNotification("ERROR", "FALLO EN SENSOR HF", "info");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const analizarImagen = async (base64) => {
    try {
      const response = await fetch(
        "https://router.huggingface.co/hf-inference/models/facebook/detr-resnet-50",
        {
          headers: { "Authorization": `Bearer ${HUGGING_FACE_TOKEN}`, "Content-Type": "application/json" },
          method: "POST",
          body: JSON.stringify({ inputs: base64, parameters: { threshold: 0.7 } }),
        }
      );
      const res = await response.json();
      if (res && Array.isArray(res)) {
        for (const objeto of res) {
          const label = objeto.label.toLowerCase();
          const tesoro = categoriaActual.items.find(t => t.palabras.some(p => label.includes(p)));
          if (tesoro) return { encontrado: true, nombre: tesoro.nombre, score: Math.round(objeto.score * 100) };
        }
      }
      return { encontrado: false };
    } catch (e) {
      return { encontrado: false };
    }
  };

  const saveTreasure = (nombre, uri, score) => {
    const ptsCaptura = Math.floor(Math.random() * 5) + 10;
    const nuevosPuntos = puntos + ptsCaptura;
    
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showNotification("¡ÉXITO!", `+${ptsCaptura} PTS: ${nombre.toUpperCase()}`, "success");
    
    setPuntos(nuevosPuntos);
    AsyncStorage.setItem('puntos', nuevosPuntos.toString());

    const nuevo = { 
        id: Date.now().toString(), 
        uri, 
        nombre, 
        fecha: new Date().toLocaleDateString(), 
        confianza: score,
        puntosGanados: ptsCaptura
    };

    setColeccion(prev => {
      const updated = [nuevo, ...prev];
      AsyncStorage.setItem('coleccion', JSON.stringify(updated));
      return updated;
    });
  };

  const showNotification = (title, body, type = 'info') => {
    setStatusMessage({ title, body, type });
    Animated.spring(slideAnim, { toValue: 50, useNativeDriver: true }).start();
    setTimeout(() => {
      Animated.timing(slideAnim, { toValue: -150, duration: 500, useNativeDriver: true }).start();
    }, 3000);
  };

  const clearHistory = async () => {
    await AsyncStorage.multiRemove(['coleccion', 'puntos']);
    setColeccion([]); 
    setPuntos(0);
    setAlertVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  };

  if (isLoading) {
    return (
      <View style={styles.splashContainer}>
        <Animated.View style={{ opacity: fadeAnim, alignItems: 'center' }}>
          <Text style={styles.splashText}>HUNT <Text style={{ color: THEME_COLOR }}>CAM</Text></Text>
          <View style={styles.splashBar} />
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <CameraView style={StyleSheet.absoluteFill} facing="back" ref={cameraRef} mode="picture" />

      {/* NOTIFICACIÓN HUD */}
      <Animated.View style={[styles.hud, { transform: [{ translateY: slideAnim }], borderLeftColor: statusMessage.type === 'success' ? '#00FF88' : THEME_COLOR }]}>
        <Text style={styles.hudTitle}>{statusMessage.title}</Text>
        <Text style={styles.hudBody}>{statusMessage.body}</Text>
      </Animated.View>

      <View style={styles.overlay}>
        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>HUNT</Text>
            <Text style={styles.points}>{puntos} PTS</Text>
          </View>
          <TouchableOpacity style={styles.logBtn} onPress={() => setModalVisible(true)}>
            <Text style={styles.logBtnText}>HISTORIAL [{coleccion.length}]</Text>
          </TouchableOpacity>
        </View>

        {/* OBJETIVO REQUERIDO */}
        <Animated.View style={[styles.luckBadge, { transform: [{ scale: luckScale }] }]}>
          <Text style={styles.luckTitle}>OBJETIVO REQUERIDO</Text>
          <Text style={styles.luckValue}>{categoriaActual ? categoriaActual.label : "---"}</Text>
        </Animated.View>

        {/* RETÍCULA Y LÁSER */}
        <View style={styles.reticleFrame}>
          <View style={styles.reticle}>
            <View style={[styles.corner, styles.tl]} /><View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} /><View style={[styles.corner, styles.br]} />
            {isAnalyzing && <Animated.View style={[styles.laser, { transform: [{ translateY: scanLineAnim }] }]} />}
          </View>
        </View>

        {/* CONTROLES CON BLOQUEO */}
        <View style={styles.footer}>
          <View style={styles.controlRow}>
            <TouchableOpacity 
              onPress={tirarSuerte} 
              style={[styles.luckBtn, (isCooldown || isAnalyzing) && { opacity: 0.2 }]} 
              disabled={isCooldown || isAnalyzing}
            >
              <DiceIcon color={THEME_COLOR} />
              <Text style={styles.luckBtnSub}>{isAnalyzing ? "LOCK" : isCooldown ? "WAIT" : "SUERTE"}</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={capturePhoto} 
              style={[styles.btnMain, (isAnalyzing || isCooldown) && { opacity: 0.5 }]} 
              disabled={isAnalyzing || isCooldown}
            >
              <View style={[styles.btnMainInner, (isAnalyzing || isCooldown) && { backgroundColor: '#333' }]} />
            </TouchableOpacity>
            
            <View style={{ width: 80 }} /> 
          </View>
        </View>
      </View>

      {/* MODAL HISTORIAL */}
      <Modal visible={modalVisible} animationType="slide">
        <View style={styles.modal}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>HISTORIAL DE CAZA</Text>
            <View style={{ flexDirection: 'row' }}>
              <TouchableOpacity onPress={() => setAlertVisible(true)} style={styles.clearBtn}>
                <Text style={styles.closeTxt}>BORRAR</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <Text style={styles.closeTxt}>X</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView contentContainerStyle={{ padding: 15 }}>
            {coleccion.length === 0 ? (
                <Text style={styles.emptyText}>NO HAY REGISTROS EN LA BASE DE DATOS</Text>
            ) : (
                coleccion.map(item => (
                <View key={item.id} style={styles.entry}>
                    <Image source={{ uri: item.uri }} style={styles.entryImg} />
                    <View style={styles.entryInfo}>
                      <Text style={styles.entryName}>{item.nombre.toUpperCase()}</Text>
                      <Text style={styles.entryPts}>+{item.puntosGanados} PTS GANADOS</Text>
                      <Text style={styles.entryMeta}>PRECISIÓN: {item.confianza}% | {item.fecha}</Text>
                    </View>
                </View>
                ))
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* MODAL ALERTA PERSONALIZADO (BORRAR REGISTROS) */}
      <Modal visible={alertVisible} transparent animationType="fade">
        <View style={styles.alertOverlay}>
            <View style={styles.alertBox}>
                <Text style={styles.alertTitle}>ALERTA DE SISTEMA</Text>
                <Text style={styles.alertBody}>¿DESEA ELIMINAR TODOS LOS REGISTROS Y PUNTOS DE LA CAZA ACTUAL? ESTA ACCIÓN NO SE PUEDE DESHACER.</Text>
                <View style={styles.alertActions}>
                    <TouchableOpacity style={styles.alertBtnSide} onPress={() => setAlertVisible(false)}>
                        <Text style={styles.alertBtnText}>CANCELAR</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.alertBtnSide, { backgroundColor: THEME_COLOR }]} onPress={clearHistory}>
                        <Text style={styles.alertBtnText}>CONFIRMAR</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  splashContainer: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  splashText: { color: '#FFF', fontSize: 40, fontWeight: '900', letterSpacing: 5 },
  splashBar: { height: 4, backgroundColor: THEME_COLOR, marginTop: 10, width: 60 },
  container: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', padding: 25 },
  hud: { position: 'absolute', top: 0, left: 20, right: 20, backgroundColor: 'rgba(0,0,0,0.9)', padding: 15, borderLeftWidth: 4, zIndex: 100 },
  hudTitle: { color: THEME_COLOR, fontSize: 10, fontWeight: 'bold' },
  hudBody: { color: '#FFF', fontSize: 14, fontWeight: 'bold' },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 40 },
  brand: { color: '#FFF', fontSize: 24, fontWeight: '900' },
  points: { color: THEME_COLOR, fontSize: 14, fontWeight: 'bold' },
  logBtn: { height: 30, borderBottomWidth: 2, borderBottomColor: THEME_COLOR },
  logBtnText: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },
  luckBadge: { position: 'absolute', top: 130, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.8)', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 2, borderWidth: 1, borderColor: THEME_COLOR, alignItems: 'center', minWidth: 200 },
  luckTitle: { color: THEME_COLOR, fontSize: 9, fontWeight: 'bold', letterSpacing: 1 },
  luckValue: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  reticleFrame: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  reticle: { width: width * 0.7, height: width * 0.7 },
  corner: { position: 'absolute', width: 20, height: 20, borderColor: THEME_COLOR },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3 },
  laser: { width: '100%', height: 2, backgroundColor: THEME_COLOR },
  footer: { marginBottom: 30 },
  controlRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  diceIcon: { width: 34, height: 34, borderWidth: 2, borderRadius: 6, padding: 4, justifyContent: 'space-between' },
  diceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  diceDot: { width: 5, height: 5, borderRadius: 3 },
  luckBtn: { alignItems: 'center', width: 80 },
  luckBtnSub: { color: THEME_COLOR, fontSize: 10, fontWeight: 'bold', marginTop: 8 },
  btnMain: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#FFF', justifyContent: 'center', alignItems: 'center' },
  btnMainInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: THEME_COLOR },
  
  modal: { flex: 1, backgroundColor: '#000' },
  modalHead: { padding: 25, paddingTop: 50, flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#222' },
  modalTitle: { color: THEME_COLOR, fontSize: 18, fontWeight: '900' },
  closeBtn: { padding: 10, backgroundColor: '#222', marginLeft: 10 },
  clearBtn: { padding: 10, borderWidth: 1, borderColor: THEME_COLOR },
  closeTxt: { color: '#FFF', fontSize: 12, fontWeight: 'bold' },
  entry: { flexDirection: 'row', marginBottom: 15, backgroundColor: '#111', borderRadius: 4, overflow: 'hidden', borderWidth: 1, borderColor: '#222' },
  entryImg: { width: 100, height: 100 },
  entryInfo: { flex: 1, padding: 12, justifyContent: 'center' },
  entryName: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
  entryPts: { color: '#00FF88', fontSize: 13, fontWeight: 'bold', marginVertical: 4 },
  entryMeta: { color: '#666', fontSize: 10 },
  emptyText: { color: '#444', textAlign: 'center', marginTop: 50, fontWeight: 'bold' },

  alertOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  alertBox: { width: '85%', backgroundColor: '#000', borderWidth: 2, borderColor: THEME_COLOR, padding: 20 },
  alertTitle: { color: THEME_COLOR, fontSize: 18, fontWeight: '900', marginBottom: 10, letterSpacing: 1 },
  alertBody: { color: '#FFF', fontSize: 14, lineHeight: 20, marginBottom: 25 },
  alertActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  alertBtnSide: { paddingVertical: 10, paddingHorizontal: 20, marginLeft: 10, backgroundColor: '#222' },
  alertBtnText: { color: '#FFF', fontSize: 12, fontWeight: 'bold' }
});